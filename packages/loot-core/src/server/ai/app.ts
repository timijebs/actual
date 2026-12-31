// GuapWise: what the "Connect your AI" settings ask the sync server for, and
// undoing in the app what an AI changed.
import * as asyncStorage from '#platform/server/asyncStorage';
import { fetch } from '#platform/server/fetch';
import { createApp } from '#server/app';
import { isForecastActive } from '#server/forecast/guapwise-forecast';
import { runMutator } from '#server/mutators';
import * as prefs from '#server/prefs';
import { getOwnServer } from '#server/server-config';
import { fullSync } from '#server/sync';
import { withUndo } from '#server/undo';
import type {
  AiChangeCell,
  AiChangeInfo,
  AiPermission,
  AiStatus,
} from '#shared/guapwise-ai';

import { undoCells } from './guapwise-ai-changes';

/**
 * - no-server: this budget only lives on this device.
 * - old-server: the server does not know about this yet.
 */
export type AiProblem =
  | 'no-server'
  | 'offline'
  | 'old-server'
  | 'already-undone'
  | 'forecast'
  | 'failed';

export type AiScreen =
  | { problem: AiProblem }
  | (AiStatus & { problem?: undefined; address: string });

type Answer = { problem?: AiProblem };

export type AiHandlers = {
  'guapwise/ai-status': typeof getStatus;
  'guapwise/ai-set-enabled': typeof setEnabled;
  'guapwise/ai-save-settings': typeof saveSettings;
  'guapwise/ai-set-permission': typeof setPermission;
  'guapwise/ai-disconnect': typeof disconnect;
  'guapwise/ai-changes': typeof listChanges;
  'guapwise/ai-undo-change': typeof undoChange;
};

export const app = createApp<AiHandlers>();
app.method('guapwise/ai-status', getStatus);
app.method('guapwise/ai-set-enabled', setEnabled);
app.method('guapwise/ai-save-settings', saveSettings);
app.method('guapwise/ai-set-permission', setPermission);
app.method('guapwise/ai-disconnect', disconnect);
app.method('guapwise/ai-changes', listChanges);
app.method('guapwise/ai-undo-change', undoChange);

function serverUrl(): string | null {
  return getOwnServer()?.BASE_SERVER.replace(/\/$/, '') ?? null;
}

type Reply<T> = { problem: AiProblem } | { data: T };

async function ask<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: object,
): Promise<Reply<T>> {
  const url = serverUrl();
  const token = await asyncStorage.getItem('user-token');
  if (!url || !token) return { problem: 'no-server' };
  let response: Response;
  try {
    response = await fetch(url + '/ai' + path, {
      method,
      headers: { 'X-ACTUAL-TOKEN': token, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    return { problem: 'offline' };
  }
  // A server from before this existed answers with the web app itself
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) return { problem: 'old-server' };
  if (response.status === 409) return { problem: 'already-undone' };
  if (!response.ok) return { problem: 'failed' };
  return { data: (await response.json()).data };
}

/** For what is about this budget; it has to be on the server. */
async function askAboutBudget<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: object,
): Promise<Reply<T>> {
  const { cloudFileId, groupId } = prefs.getPrefs() ?? {};
  if (!cloudFileId || !groupId) return { problem: 'no-server' };
  return ask<T>(
    method,
    `/budgets/${encodeURIComponent(cloudFileId)}${path}`,
    body,
  );
}

function toAnswer(reply: Reply<unknown>): Answer {
  return 'problem' in reply ? { problem: reply.problem } : {};
}

async function getStatus(): Promise<AiScreen> {
  const reply = await askAboutBudget<AiStatus>('GET', '/status');
  if ('problem' in reply) return { problem: reply.problem };
  return { ...reply.data, address: `${serverUrl()}/mcp` };
}

async function setEnabled({ enabled }: { enabled: boolean }): Promise<Answer> {
  return toAnswer(await ask('POST', '/enabled', { enabled }));
}

async function saveSettings(settings: {
  hiddenAccounts?: string[];
  rules?: string;
}): Promise<Answer> {
  return toAnswer(await askAboutBudget('POST', '/settings', settings));
}

async function setPermission({
  id,
  permission,
}: {
  id: string;
  permission: AiPermission;
}): Promise<Answer> {
  return toAnswer(
    await askAboutBudget('POST', `/connections/${encodeURIComponent(id)}`, {
      permission,
    }),
  );
}

async function disconnect({ id }: { id: string }): Promise<Answer> {
  return toAnswer(
    await askAboutBudget('DELETE', `/connections/${encodeURIComponent(id)}`),
  );
}

async function listChanges(): Promise<
  { problem: AiProblem } | { problem?: undefined; changes: AiChangeInfo[] }
> {
  const reply = await askAboutBudget<AiChangeInfo[]>('GET', '/changes');
  return 'problem' in reply
    ? { problem: reply.problem }
    : { changes: reply.data };
}

/** Undoes one change; `kept` counts values that were edited since. */
async function undoChange({
  id,
}: {
  id: string;
}): Promise<{ problem: AiProblem } | { problem?: undefined; kept: number }> {
  if (isForecastActive()) return { problem: 'forecast' };
  // This device may not have the change yet
  const synced = await fullSync();
  if ('error' in synced) return { problem: 'offline' };
  const reply = await askAboutBudget<{ cells: AiChangeCell[] }>(
    'POST',
    `/changes/${encodeURIComponent(id)}/undo`,
  );
  if ('problem' in reply) return { problem: reply.problem };
  const { cells } = reply.data;
  return runMutator(() => withUndo(() => undoCells(cells)));
}
