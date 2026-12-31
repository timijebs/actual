// GuapWise: the devices signed in to the user's own server, and signing the
// others out.
import * as asyncStorage from '#platform/server/asyncStorage';
import { fetch } from '#platform/server/fetch';
import { getServer } from '#server/server-config';

export type SignedInDevice = {
  id: string;
  userAgent: string | null;
  /** Epoch seconds; null: before the server kept this. */
  signedInAt: number | null;
  lastSeenAt: number | null;
  isCurrent: boolean;
};

/** - old-server: the server does not know about this yet. */
export type DevicesProblem = 'offline' | 'old-server' | 'failed';

async function ask<T>(
  path: string,
  body?: object,
): Promise<{ problem: DevicesProblem } | { problem?: undefined; data: T }> {
  const server = getServer();
  const token = await asyncStorage.getItem('user-token');
  if (!server || !token) return { problem: 'failed' };
  let response: Response;
  try {
    response = await fetch(
      server.BASE_SERVER.replace(/\/$/, '') + '/devices' + path,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          'X-ACTUAL-TOKEN': token,
          'Content-Type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
  } catch {
    return { problem: 'offline' };
  }
  // A server from before this existed answers with the web app itself
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) return { problem: 'old-server' };
  if (!response.ok) return { problem: 'failed' };
  return { data: (await response.json()).data };
}

export async function listDevices() {
  return ask<SignedInDevice[]>('/');
}

export async function signOutDevice({ id }: { id: string }) {
  return ask<object>('/sign-out', { id });
}

export async function signOutOtherDevices() {
  return ask<{ signedOut: number }>('/sign-out-others', {});
}
