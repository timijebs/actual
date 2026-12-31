// GuapWise: the budget engine a connected AI works through. The sync server
// starts this as its own process, one budget at a time, and stops it when it
// is idle, so the server itself never holds a budget in memory.
import { rmSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  AiToolError,
  runAiTool,
  undoAiChange,
} from '@actual-app/core/server/ai/guapwise-ai-tools';
import { stopBackupService } from '@actual-app/core/server/budgetfiles/backups';
import { init } from '@actual-app/core/server/main';
import type { lib } from '@actual-app/core/server/main';
import { leaveSchedulesToTheApp } from '@actual-app/core/server/schedules/app';
import { unlisten as leaveOldRowsToTheApp } from '@actual-app/core/server/sync/migrate';
import { leaveHalfTransfersToTheApp } from '@actual-app/core/server/transactions/guapwise-half-transfers';
import type {
  AiWorkerReply,
  AiWorkerRequest,
} from '@actual-app/core/shared/guapwise-ai';

let engine: typeof lib | null = null;
let copyDir: string | null = null;

/** A broken copy of the budget; the sync server throws it away. */
class CopyError extends Error {}

/** The change is in the copy, but may not have reached the server. */
class UnsavedError extends Error {}

async function open({
  dataDir,
  serverURL,
  token,
  fileId,
}: Extract<AiWorkerRequest, { type: 'open' }>) {
  copyDir = dataDir;
  leaveSchedulesToTheApp();
  // No password: this process has a token of its own, for one budget only
  engine = await init({ dataDir, serverURL, password: '' });
  await engine.send('subscribe-set-token', { token });
  const local = (await engine.send('get-budgets')).find(
    budget => budget.cloudFileId === fileId,
  );
  let id = local?.id;
  if (!id) {
    const result = await engine.send('download-budget', {
      cloudFileId: fileId,
    });
    if (result.error || !result.id) {
      throw new CopyError(`download: ${result.error?.reason ?? 'unknown'}`);
    }
    id = result.id;
  }
  const { error } = await engine.send('load-budget', { id });
  if (error) throw new CopyError(`load: ${error}`);
  stopBackupService();
  // Tidying up old rows is a change too, which the user's own app makes
  leaveOldRowsToTheApp();
  // So is putting right what two devices did to one transfer
  leaveHalfTransfersToTheApp();
}

async function sync() {
  if (!engine) throw new CopyError('no budget is open');
  const result = await engine.send('sync');
  if ('error' in result) throw new CopyError(`sync: ${result.error.reason}`);
}

async function handle(request: AiWorkerRequest): Promise<unknown> {
  if (request.type === 'open') {
    await open(request);
    return null;
  }
  // What the user did on their phone a second ago counts
  await sync();
  const value =
    request.type === 'undo'
      ? await undoAiChange(request.cells)
      : await runAiTool(request.name, request.args, request.access);
  if (request.type === 'undo' || ('change' in value && value.change)) {
    // Only what reached the server is a change
    try {
      await sync();
    } catch {
      await sleep(1000);
      await sync().catch(error => {
        throw new UnsavedError(String(error));
      });
    }
  }
  return value;
}

function reply(message: AiWorkerReply) {
  process.send?.(message);
}

let queue: Promise<void> = Promise.resolve();

process.on('message', (request: AiWorkerRequest) => {
  queue = queue.then(async () => {
    try {
      reply({ id: request.id, ok: true, value: await handle(request) });
    } catch (error) {
      reply({
        id: request.id,
        ok: false,
        kind:
          error instanceof AiToolError
            ? 'tool'
            : error instanceof CopyError
              ? 'copy'
              : error instanceof UnsavedError
                ? 'unsaved'
                : 'internal',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });
});

// Never outlive the server, and leave no budget behind
process.on('disconnect', () => {
  if (copyDir) rmSync(copyDir, { recursive: true, force: true });
  process.exit(0);
});
