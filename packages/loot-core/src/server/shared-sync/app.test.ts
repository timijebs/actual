import * as asyncStorage from '#platform/server/asyncStorage';
import * as fs from '#platform/server/fs';
import * as cloudStorage from '#server/cloud-storage';
import { PostError } from '#server/errors';
import { handlers } from '#server/main';
import { post } from '#server/post';
import {
  getOwnServer,
  getServer,
  isSharedServer,
  setServer,
} from '#server/server-config';

vi.mock('#server/post', async importOriginal => ({
  ...(await importOriginal<object>()),
  post: vi.fn(),
}));

const URL = 'https://app.example';
const signIn = () =>
  handlers['guapwise/sync-sign-in']({
    url: URL,
    ticket: 'ticket',
    code: '12345678',
  });

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.mocked(post).mockReset();
  setServer(null);
  fs._setDocumentDir(__dirname); // no budgets there
  await asyncStorage.multiRemove(['user-token', 'server-url']);
});

describe('signing in to the server everybody shares', () => {
  it('never makes it a place for bank keys, tokens or prices', async () => {
    vi.mocked(post).mockResolvedValue({ token: 'mine' });
    vi.spyOn(cloudStorage, 'listRemoteFiles').mockResolvedValue([]);

    expect(await signIn()).toEqual({ budgets: [] });
    expect(getServer()?.BASE_SERVER).toBe(URL);
    expect(isSharedServer()).toBe(true);
    expect(getOwnServer()).toBeNull();
  });

  it('changes nothing with a wrong code', async () => {
    vi.mocked(post).mockRejectedValue(new PostError('wrong-code'));

    expect(await signIn()).toEqual({ problem: 'wrong-code' });
    expect(getServer()).toBeNull();
    expect(await asyncStorage.getItem('user-token')).toBeFalsy();
  });

  it('leaves everything as it was when the connection goes halfway', async () => {
    setServer('https://my-own.example');
    vi.mocked(post).mockResolvedValue({ token: 'mine' });
    vi.spyOn(cloudStorage, 'listRemoteFiles').mockResolvedValue(null as never);

    expect(await signIn()).toEqual({ problem: 'offline' });
    expect(getOwnServer()?.BASE_SERVER).toBe('https://my-own.example');
    expect(await asyncStorage.getItem('user-token')).toBeFalsy();
  });
});
