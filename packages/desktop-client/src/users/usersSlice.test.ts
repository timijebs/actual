import * as connection from '@actual-app/core/platform/client/connection';
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mergeLocalPrefs } from '#prefs/prefsSlice';
import { configureAppStore } from '#redux/store';

import { getUserData, loadUserData } from './usersSlice';

const SIGNED_IN = { offline: false, userName: '' };
let user: typeof SIGNED_IN | { offline: true } | null;

function openBudget() {
  const store = configureAppStore({ queryClient: new QueryClient() });
  store.dispatch(loadUserData({ data: SIGNED_IN }));
  store.dispatch(mergeLocalPrefs({ id: 'my-budget' }));
  return store;
}

type Store = ReturnType<typeof openBudget>;

const notes = (store: Store) =>
  store.getState().notifications.notifications.map(note => note.id);

beforeEach(() => {
  const answer = async (name: string) =>
    name === 'subscribe-get-user' ? user : null;
  vi.spyOn(connection, 'send').mockImplementation(
    answer as unknown as typeof connection.send,
  );
});

describe('a device that was signed out from another one', () => {
  it('closes the budget and says so, until it is signed in again', async () => {
    const store = openBudget();
    user = null;
    await store.dispatch(getUserData());
    expect(store.getState().prefs.local?.id).toBeUndefined();
    expect(store.getState().user.data).toBeNull();
    expect(notes(store)).toEqual(['signed-out-elsewhere']);

    user = SIGNED_IN;
    await store.dispatch(getUserData());
    expect(notes(store)).toEqual([]);
  });

  it('keeps the budget open while the server cannot be reached', async () => {
    const store = openBudget();
    user = { offline: true };
    await store.dispatch(getUserData());
    expect(store.getState().prefs.local?.id).toBe('my-budget');
    expect(notes(store)).toEqual([]);
  });
});
