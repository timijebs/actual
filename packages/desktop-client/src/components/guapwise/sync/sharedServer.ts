import { useEffect, useSyncExternalStore } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import type { SharedServerInfo } from '@actual-app/core/shared/guapwise-shared-sync';

import { useIsSharedServer, useServerURL } from '#components/ServerContext';

/** Where GuapWise and its shared server live. */
export const HOME_ADDRESS = 'https://app.guapwise.eu';

/** The address GuapWise had before; budgets saved there stay there. */
const OLD_ADDRESS = /^guapwise(-[a-z0-9-]+)?\.vercel\.app$/;

export type SharedServer = SharedServerInfo & { url: string };

type PageAddress = Pick<Location, 'protocol' | 'hostname' | 'origin'>;

export function isOldAddress({ hostname }: Pick<Location, 'hostname'>) {
  return OLD_ADDRESS.test(hostname);
}

/**
 * The only server that is asked whether it is a shared one: the one this page
 * came from. Somebody's own server is thus never mixed up with ours.
 */
export function addressToAsk(page: PageAddress): string | null {
  if (isOldAddress(page)) return HOME_ADDRESS;
  return /^https?:$/.test(page.protocol) ? page.origin : null;
}

let found: SharedServer | null = null;
let isAsking = false;
let hasAnswer = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function noteSharedServer(url: string, info: SharedServerInfo) {
  found = { url, ...info };
  hasAnswer = true;
  listeners.forEach(listener => listener());
}

/** Asks once; again only when there was no connection. */
export async function findSharedServer(): Promise<SharedServer | null> {
  const url = addressToAsk(window.location);
  if (hasAnswer || isAsking || !url) return found;
  isAsking = true;
  try {
    const answer = await send('subscribe-needs-bootstrap', { url });
    if ('shared' in answer && answer.shared) {
      noteSharedServer(url, answer.shared);
    } else {
      hasAnswer = !('error' in answer && answer.error === 'network-failure');
    }
  } finally {
    isAsking = false;
  }
  return found;
}

/** The shared server this device could use; null when there is none. */
export function useSharedServer(): SharedServer | null {
  const serverURL = useServerURL();
  const isShared = useIsSharedServer();
  const server = useSyncExternalStore(subscribe, () => found);
  const isWanted = !serverURL || isShared;

  useEffect(() => {
    if (!isWanted) return;
    const ask = () => void findSharedServer();
    ask();
    window.addEventListener('online', ask);
    return () => window.removeEventListener('online', ask);
  }, [isWanted]);

  return isWanted ? server : null;
}

/** Can the budgets here be on every device, by signing in with an email? */
export function useHasSharedSync(): boolean {
  const server = useSharedServer();
  return useIsSharedServer() || server != null;
}

/** The live app's old address. Its previews are for trying things out. */
const OLD_HOME = 'guapwise.vercel.app';

/**
 * Where someone who has nothing saved at the old address should go: the same
 * page at the new one, once that is up. Null: stay here.
 */
export async function newHomeFor(address: string): Promise<string | null> {
  const page = new URL(address);
  if (page.hostname !== OLD_HOME) return null;
  // Whoever is signed in to a server here stays with it
  if (await send('get-server-url')) return null;
  // Opening the app never waits long for this
  const server = await Promise.race([
    findSharedServer(),
    new Promise<null>(resolve => setTimeout(() => resolve(null), 4000)),
  ]);
  return server ? server.url + page.pathname + page.search : null;
}
