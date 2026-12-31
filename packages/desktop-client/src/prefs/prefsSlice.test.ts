import type { GlobalPrefs } from '@actual-app/core/types/prefs';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

async function setup() {
  vi.resetModules();
  const { initServer } =
    await import('@actual-app/core/platform/client/connection');
  const { configureTestAppStore, createTestQueryClient } =
    await import('#mocks');
  const { loadGlobalPrefs, loadPrefs, saveGlobalPrefs } =
    await import('./prefsSlice');
  const { closeBudget } = await import('#budgetfiles/budgetfilesSlice');

  let storedGlobalPrefs: GlobalPrefs = {};
  let globalLoads = 0;
  let whileClosing: (() => Promise<unknown>) | undefined;
  let releaseFirstLoad: (() => void) | undefined;

  initServer({
    'load-prefs': async () => ({ id: 'my-budget' }),
    'close-budget': async () => {
      await whileClosing?.();
      return 'ok';
    },
    'preferences/get': async () => ({}),
    'save-global-prefs': async prefs => {
      storedGlobalPrefs = { ...storedGlobalPrefs, ...prefs };
      return 'ok';
    },
    'load-global-prefs': async () => {
      const snapshot = storedGlobalPrefs;
      globalLoads++;
      if (globalLoads === 1) {
        await new Promise<void>(resolve => {
          releaseFirstLoad = resolve;
        });
      }
      return snapshot;
    },
  });

  return {
    store: configureTestAppStore({ queryClient: createTestQueryClient() }),
    loadGlobalPrefs,
    loadPrefs,
    saveGlobalPrefs,
    closeBudget,
    doWhileClosing: (action: () => Promise<unknown>) => {
      whileClosing = action;
    },
    waitForFirstLoad: () => vi.waitFor(() => expect(globalLoads).toBe(1)),
    releaseFirstLoad: () => releaseFirstLoad?.(),
  };
}

describe('prefsSlice', () => {
  it('stays closed when a budget closes while its settings load', async () => {
    const { store, loadPrefs, closeBudget, ...server } = await setup();
    store.dispatch({
      type: 'prefs/setPrefs',
      payload: { local: { id: 'my-budget' }, global: {}, synced: {} },
    });

    const loading = store.dispatch(loadPrefs());
    await server.waitForFirstLoad();
    await store.dispatch(closeBudget());
    server.releaseFirstLoad();
    await loading;

    expect(store.getState().prefs.local.id).toBeUndefined();
  });

  it('stays closed when settings are asked for while a budget closes', async () => {
    const { store, loadPrefs, closeBudget, ...server } = await setup();
    store.dispatch({
      type: 'prefs/setPrefs',
      payload: { local: { id: 'my-budget' }, global: {}, synced: {} },
    });

    // A sync that ends just then loads the settings again
    server.doWhileClosing(async () => {
      const loading = store.dispatch(loadPrefs());
      await server.waitForFirstLoad();
      server.releaseFirstLoad();
      await loading;
    });
    await store.dispatch(closeBudget());

    expect(store.getState().prefs.local.id).toBeUndefined();
  });

  it('keeps a global pref saved while loadGlobalPrefs is in flight', async () => {
    const { store, loadGlobalPrefs, saveGlobalPrefs, ...server } =
      await setup();

    const loading = store.dispatch(loadGlobalPrefs());
    await server.waitForFirstLoad();
    await store.dispatch(saveGlobalPrefs({ prefs: { theme: 'light' } }));
    server.releaseFirstLoad();
    await loading;

    expect(store.getState().prefs.global.theme).toBe('light');
  });

  it('keeps a global pref saved while loadPrefs is in flight', async () => {
    const { store, loadPrefs, saveGlobalPrefs, ...server } = await setup();

    const loading = store.dispatch(loadPrefs());
    await server.waitForFirstLoad();
    await store.dispatch(saveGlobalPrefs({ prefs: { theme: 'light' } }));
    server.releaseFirstLoad();
    await loading;

    expect(store.getState().prefs.global.theme).toBe('light');
  });
});
