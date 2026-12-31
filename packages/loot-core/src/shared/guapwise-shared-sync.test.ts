import { cleanCode, syncProblem } from './guapwise-shared-sync';

describe('signing in to the shared server', () => {
  it('takes a code however it is typed or pasted', () => {
    expect(cleanCode('1234 5678')).toBe('12345678');
    expect(cleanCode(' 1234-5678\n')).toBe('12345678');
  });

  it('knows what went wrong, whoever says so', () => {
    expect(syncProblem('wrong-code')).toBe('wrong-code');
    expect(syncProblem('network-failure')).toBe('offline');
    expect(syncProblem('token-expired')).toBe('signed-out');
    expect(syncProblem('something new')).toBe('failed');
    expect(syncProblem(undefined)).toBe('failed');
  });
});
