// GuapWise: runs the budget engine for connected AIs in a process of its own
// (packages/api/guapwise-ai-worker.ts). It starts at the first question, holds
// one budget at a time, and stops when nobody has asked anything for a while,
// so a small server only gives up the memory while an AI is really working.
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  AiAccess,
  AiChange,
  AiChangeCell,
  AiToolName,
  AiWorkerReply,
  AiWorkerRequest,
} from '@actual-app/core/shared/guapwise-ai';
import createDebug from 'debug';
import express from 'express';

import { handlers as syncApp } from '#app-sync';
import { config } from '#load-config';
import {
  createWorkerToken,
  dropWorkerToken,
  setWorkerCanWrite,
} from '#util/ai-worker-token';

const debug = createDebug('actual:ai');

const IDLE_MS = 5 * 60 * 1000;
const OPEN_MS = 150 * 1000;
const CALL_MS = 60 * 1000;
const MAX_HEAP_MB = 256;
const MAX_WAITING = 20;

/** Something the AI can read and act on. */
export class AiCallError extends Error {}

/** The process or its copy of the budget went bad. */
class BrokenWorkerError extends Error {
  constructor(
    message: string,
    /** Whether the budget may have changed before it went wrong. */
    readonly mayHaveRun: boolean,
  ) {
    super(message);
  }
}

type RequestBody =
  | Omit<Extract<AiWorkerRequest, { type: 'open' }>, 'id'>
  | Omit<Extract<AiWorkerRequest, { type: 'call' }>, 'id'>
  | Omit<Extract<AiWorkerRequest, { type: 'undo' }>, 'id'>;

type Budget = { userId: string; fileId: string };

function workerFile(): string {
  const here = resolve(fileURLToPath(import.meta.url), '..');
  // Bundled into build/ or build/chunks/; from src/ when testing
  const file = [
    join(here, 'ai-worker/index.cjs'),
    join(here, '../ai-worker/index.cjs'),
    join(here, '../../build/ai-worker/index.cjs'),
  ].find(path => existsSync(path));
  if (!file) throw new Error('The AI worker is not built (build:ai-worker)');
  return file;
}

/** The worker syncs through this address: this machine only, sync only. */
let syncUrl: Promise<string> | null = null;
function getSyncUrl(): Promise<string> {
  syncUrl ??= new Promise((done, failed) => {
    const app = express();
    app.use(
      express.raw({
        type: 'application/actual-sync',
        limit: `${config.get('upload.fileSizeSyncLimitMB')}mb`,
      }),
    );
    app.use('/sync', syncApp);
    const server = createServer(app);
    server.on('error', error => {
      syncUrl = null;
      failed(error);
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.unref();
      if (address === null || typeof address === 'string') {
        failed(new Error('No port for the AI worker'));
        return;
      }
      done(`http://127.0.0.1:${address.port}`);
    });
  });
  return syncUrl;
}

class BudgetWorker {
  private child: ChildProcess;
  private token: string;
  private nextId = 1;
  private waiting = new Map<number, (reply: AiWorkerReply | null) => void>();
  private lastErrors = '';
  isRunning = true;

  constructor(
    readonly budget: Budget,
    private readonly dataDir: string,
  ) {
    this.token = createWorkerToken(budget);
    this.child = fork(workerFile(), [], {
      execArgv: [`--max-old-space-size=${MAX_HEAP_MB}`],
      // Nothing else of the server's: no passwords, no bank keys
      env: {
        NODE_ENV: 'production',
        PATH: process.env.PATH,
        TZ: process.env.TZ,
      },
      cwd: dataDir,
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    this.child.stderr?.on('data', data => {
      this.lastErrors = (this.lastErrors + String(data)).slice(-2000);
    });
    this.child.on('message', (reply: AiWorkerReply) => {
      this.waiting.get(reply.id)?.(reply);
    });
    this.child.on('error', () => this.ended());
    this.child.on('exit', code => {
      if (code) {
        console.log(`The AI worker stopped with code ${code}`);
        debug(this.lastErrors);
      }
      this.ended();
    });
  }

  private ended() {
    this.isRunning = false;
    dropWorkerToken(this.token);
    for (const answer of this.waiting.values()) answer(null);
    this.waiting.clear();
  }

  stop() {
    this.ended();
    this.child.kill('SIGKILL');
  }

  async open() {
    await this.ask(
      {
        type: 'open',
        dataDir: this.dataDir,
        serverURL: await getSyncUrl(),
        token: this.token,
        fileId: this.budget.fileId,
      },
      OPEN_MS,
    );
  }

  /** Only while a change is asked for can anything reach the real budget. */
  async askToChange(request: RequestBody): Promise<unknown> {
    setWorkerCanWrite(this.token, true);
    try {
      return await this.ask(request);
    } finally {
      setWorkerCanWrite(this.token, false);
    }
  }

  async ask(request: RequestBody, limit = CALL_MS): Promise<unknown> {
    const id = this.nextId++;
    const reply = await new Promise<AiWorkerReply | null>(answer => {
      const timer = setTimeout(() => {
        console.log('The AI worker took too long');
        this.stop();
      }, limit);
      this.waiting.set(id, value => {
        clearTimeout(timer);
        this.waiting.delete(id);
        answer(value);
      });
      if (!this.isRunning) {
        this.waiting.get(id)?.(null);
        return;
      }
      this.child.send({ id, ...request }, error => {
        if (error) this.waiting.get(id)?.(null);
      });
    });
    if (!reply) throw new BrokenWorkerError('The AI worker stopped', true);
    if (!('kind' in reply)) return reply.value;
    if (reply.kind === 'tool') throw new AiCallError(reply.message);
    if (reply.kind === 'copy' || reply.kind === 'unsaved') {
      throw new BrokenWorkerError(reply.message, reply.kind === 'unsaved');
    }
    throw new Error(reply.message);
  }
}

let worker: BudgetWorker | null = null;
let dataDir: string | null = null;
/** The budget the copy in `dataDir` is of. */
let copyOf: string | null = null;
let idleTimer: NodeJS.Timeout | null = null;
let queue: Promise<unknown> = Promise.resolve();
let waitingCalls = 0;

function removeCopy() {
  if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  dataDir = null;
}

/** Stops the process; the copy of the budget goes too unless kept. */
export function stopBudgetWorker({ keepCopy = false } = {}) {
  worker?.stop();
  worker = null;
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  if (!keepCopy) {
    removeCopy();
    copyOf = null;
  }
}

let isWatchingExit = false;

/** No copy of a budget may stay behind when the server stops. */
function cleanUpOnExit() {
  if (isWatchingExit) return;
  isWatchingExit = true;
  process.on('exit', () => stopBudgetWorker());
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      stopBudgetWorker();
      process.kill(process.pid, signal);
    });
  }
}

async function getWorker(budget: Budget): Promise<BudgetWorker> {
  const key = `${budget.userId}/${budget.fileId}`;
  if (worker?.isRunning && copyOf === key) return worker;
  stopBudgetWorker({ keepCopy: copyOf === key });
  cleanUpOnExit();
  dataDir ??= mkdtempSync(join(tmpdir(), 'guapwise-ai-'));
  copyOf = key;
  const started = Date.now();
  worker = new BudgetWorker(budget, dataDir);
  await worker.open();
  debug('Opened the budget in %d ms', Date.now() - started);
  return worker;
}

async function run(
  budget: Budget,
  request: RequestBody,
  isChange: boolean,
): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    let isOpen = false;
    try {
      const running = await getWorker(budget);
      isOpen = true;
      return await (isChange
        ? running.askToChange(request)
        : running.ask(request));
    } catch (error) {
      if (!(error instanceof BrokenWorkerError)) throw error;
      debug('The AI worker broke: %s', error.message);
      // Start again with a fresh copy; never repeat a change that may have
      // gone through
      stopBudgetWorker();
      if (isOpen && isChange && error.mayHaveRun) {
        throw new AiCallError(
          'GuapWise stopped halfway, so it is not sure whether this was saved. Look at the budget before trying again.',
        );
      }
      if (attempt >= 2) throw error;
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(
        () => stopBudgetWorker({ keepCopy: true }),
        IDLE_MS,
      );
      idleTimer.unref();
    }
  }
}

/** One call at a time: two could undo each other's work. */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (waitingCalls >= MAX_WAITING) {
    throw new AiCallError('GuapWise is busy. Try again in a moment.');
  }
  waitingCalls++;
  const turn = queue.then(work);
  // The next call goes ahead after a failed one too
  queue = turn.catch(() => undefined);
  try {
    return await turn;
  } finally {
    waitingCalls--;
  }
}

/**
 * `getAccess` is asked when it is this call's turn, so a connection that was
 * ended or limited while it waited does not get through; it throws then.
 */
export function callBudgetTool(
  budget: Budget,
  name: AiToolName,
  args: object,
  getAccess: () => AiAccess,
  isChange: boolean,
) {
  return inTurn(
    async () =>
      run(
        budget,
        { type: 'call', name, args, access: getAccess() },
        isChange,
      ) as Promise<{
        result: object;
        change: AiChange | null;
      }>,
  );
}

export function undoInBudget(
  budget: Budget,
  cells: AiChangeCell[],
  getAccess: () => AiAccess,
) {
  return inTurn(async () => {
    getAccess();
    return run(budget, { type: 'undo', cells }, true) as Promise<{
      kept: number;
    }>;
  });
}
