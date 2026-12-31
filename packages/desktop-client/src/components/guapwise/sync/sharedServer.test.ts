import { addressToAsk, HOME_ADDRESS, isOldAddress } from './sharedServer';

describe('which server is asked whether laptop and phone can share', () => {
  const ask = (address: string) => addressToAsk(new URL(address));

  it('is the one the page came from, and no other', () => {
    expect(ask('https://app.guapwise.eu/budget')).toBe(HOME_ADDRESS);
    expect(ask('https://budget.example.org/')).toBe(
      'https://budget.example.org',
    );
  });

  it('is the new address when the page is at the old one', () => {
    expect(ask('https://guapwise.vercel.app/?demo')).toBe(HOME_ADDRESS);
    expect(ask('https://guapwise-git-a-b.vercel.app/')).toBe(HOME_ADDRESS);
  });

  it('is none when the app is not on a website', () => {
    expect(ask('app://actual/index.html')).toBeNull();
  });

  it('does not take look-alikes for the old address', () => {
    for (const hostname of [
      'guapwise.vercel.app.example.org',
      'notguapwise.vercel.app',
      'guapwise.example.org',
    ]) {
      expect(isOldAddress({ hostname })).toBe(false);
    }
  });
});
