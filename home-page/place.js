// Opens the right home page by itself: a device on Nigerian time gets
// /ng/, everybody else the main page. Runs before the page shows. Nothing is
// sent anywhere. Whoever presses "the page for Europe" stays there next time,
// and the app then also starts without the Nigerian touches.
(() => {
  const KEY = 'guapwise-page';
  const remembered = {
    get() {
      try {
        return localStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    set(value) {
      try {
        if (value) localStorage.setItem(KEY, value);
        else localStorage.removeItem(KEY);
      } catch {
        // A browser that keeps nothing: the address still says it this time
      }
    },
  };

  if (document.documentElement.lang === 'en-NG') {
    remembered.set(null);
    return;
  }

  const asked =
    new URLSearchParams(window.location.search).get('page') === 'eu';
  if (asked) remembered.set('eu');

  // Browsers also say Lagos for its neighbours, where people read French,
  // Portuguese or Spanish
  const isNigerian =
    Intl.DateTimeFormat().resolvedOptions().timeZone === 'Africa/Lagos' &&
    !/^(fr|pt|es)\b/i.test(navigator.language);
  if (!isNigerian) return;

  if (asked || remembered.get() === 'eu') {
    document.addEventListener('DOMContentLoaded', () => {
      for (const link of document.querySelectorAll(
        'a[href^="https://app.guapwise.eu/"], a[href="/"], a[href^="/?"]',
      )) {
        const url = new URL(link.href);
        url.searchParams.set('country', 'eu');
        link.href = url;
      }
    });
    return;
  }
  window.location.replace(`ng/${window.location.hash}`);
})();
