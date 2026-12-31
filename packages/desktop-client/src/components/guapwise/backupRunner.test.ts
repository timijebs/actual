import { send } from '@actual-app/core/platform/client/connection';

import { dayOf } from './backupFolder';
import { saveCopy } from './backupRunner';
import * as store from './backupStore';

vi.mock('@actual-app/core/platform/client/connection', () => ({
  send: vi.fn(),
}));

/** A folder on the computer, in memory. */
function makeFolder() {
  const files = new Map<string, string>();
  const handle = {
    name: 'Backups',
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFileHandle: async (name: string) => ({
      createWritable: async () => ({
        write: async (data: Uint8Array) => {
          files.set(name, new TextDecoder().decode(data));
        },
        close: async () => undefined,
        abort: async () => undefined,
      }),
    }),
    removeEntry: async (name: string) => void files.delete(name),
    async *keys() {
      yield* files.keys();
    },
  };
  return { files, handle };
}

const holds = (words: string) =>
  vi
    .mocked(send)
    .mockResolvedValue({ data: new TextEncoder().encode(words) } as never);

describe('saving a copy to the folder', () => {
  it('leaves the good copy alone when an older one was just restored', async () => {
    localStorage.clear();
    const { files, handle } = makeFolder();
    vi.spyOn(store, 'loadFolderHandle').mockResolvedValue(handle);
    const name = `GuapWise-Home-${dayOf(new Date())}`;

    holds('today');
    expect(await saveCopy({ id: 'home', name: 'Home' })).toBe('saved');
    // Yesterday's copy, opened again, is a second budget called Home
    holds('yesterday');
    expect(await saveCopy({ id: 'restored', name: 'Home' })).toBe('saved');
    expect(Object.fromEntries(files)).toEqual({
      [`${name}.zip`]: 'today',
      [`${name} (2).zip`]: 'yesterday',
    });

    // Each goes on with its own file
    holds('today, later');
    await saveCopy({ id: 'home', name: 'Home' });
    expect(files.get(`${name}.zip`)).toBe('today, later');
    expect(files.size).toBe(2);
  });
});
