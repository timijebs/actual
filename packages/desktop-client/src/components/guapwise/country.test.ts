import { currentCountry, rememberCountryFromAddress } from './country';
import { demoHasOpened } from './demo';

function openAt(address: string) {
  window.history.replaceState(null, '', address);
  rememberCountryFromAddress();
}

describe('the country of a new budget', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('is the one the home page asked for, until the other page opens', () => {
    openAt('/?country=ng&demo');
    expect(currentCountry('Europe/Paris')).toBe('NG');
    // The demo itself still has to be opened, and a refresh opens the same one
    expect(window.location.search).toBe('?country=ng&demo');
    demoHasOpened();
    expect(window.location.search).toBe('');

    openAt('/');
    expect(currentCountry('Europe/Paris')).toBe('NG');
    openAt('/?demo');
    expect(currentCountry('Europe/Paris')).toBeNull();
  });

  it('is Nigeria for a device there', () => {
    expect(currentCountry('Africa/Lagos')).toBe('NG');
    expect(currentCountry('Africa/Accra')).toBeNull();
  });

  it('is none for a device there that came from the page for Europe', () => {
    openAt('/?country=eu&demo');
    expect(currentCountry('Africa/Lagos')).toBeNull();
    openAt('/');
    expect(currentCountry('Africa/Lagos')).toBeNull();
    openAt('/?country=ng');
    expect(currentCountry('Europe/Paris')).toBe('NG');
  });

  it('ignores a country without touches of its own', () => {
    openAt('/?country=fr');
    expect(currentCountry('Europe/Paris')).toBeNull();
    expect(window.location.search).toBe('');
  });
});
