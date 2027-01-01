// The guides: steps for a laptop or for a phone, and the search. Nothing is
// sent anywhere; the chosen device is remembered in the browser.
(() => {
  const KEY = 'guapwise-guide-device';
  const page = document.documentElement;
  page.classList.add('has-script');

  let device = null;
  try {
    device = localStorage.getItem(KEY);
  } catch {
    // A browser that keeps nothing: the size of the screen decides
  }
  if (device !== 'laptop' && device !== 'phone') {
    device = matchMedia('(max-width: 720px)').matches ? 'phone' : 'laptop';
  }
  page.dataset.device = device;

  const plain = text =>
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replaceAll("'", "'")
      .toLowerCase();

  document.addEventListener('DOMContentLoaded', () => {
    const buttons = [...document.querySelectorAll('.device button')];
    const show = () => {
      for (const button of buttons) {
        button.setAttribute(
          'aria-pressed',
          String(button.dataset.device === page.dataset.device),
        );
      }
    };
    for (const button of buttons) {
      button.addEventListener('click', () => {
        page.dataset.device = button.dataset.device;
        try {
          localStorage.setItem(KEY, button.dataset.device);
        } catch {
          // Then only this page knows
        }
        show();
      });
    }
    show();

    const search = document.querySelector('.search input');
    if (!search) return;
    const shelves = [...document.querySelectorAll('.shelf')].map(shelf => ({
      shelf,
      rows: [...shelf.querySelectorAll('[data-words]')].map(row => ({
        row,
        words: plain(row.dataset.words),
      })),
      isAnswers: shelf.classList.contains('answers'),
    }));
    const find = () => {
      const asked = plain(search.value).split(/\s+/).filter(Boolean);
      const isSearching = asked.length > 0;
      let found = 0;
      for (const { shelf, rows, isAnswers } of shelves) {
        let here = 0;
        for (const { row, words } of rows) {
          row.hidden = !asked.every(word => words.includes(word));
          if (!row.hidden) here += 1;
        }
        shelf.hidden = here === 0 || (isAnswers && !isSearching);
        if (!shelf.hidden) found += here;
      }
      document.querySelector('.first').hidden = isSearching;
      document.querySelector('.nothing').hidden = found > 0;
    };
    search.addEventListener('input', find);
    // The browser fills it in again after "back"
    if (search.value) find();
  });
})();
