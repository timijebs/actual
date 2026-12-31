// The two things a visitor can press on the home page: placing the last of the
// money, and buying something from a made-up budget. Every amount, name and
// currency is read from the page itself, so this serves the page in euros and
// the one in naira. No tracking, nothing is stored.

const split = document.querySelector('.split');
const later = split.querySelector('[data-later]');
const free = split.querySelector('[data-free]');

// "€37.07" is in cents, "₦12,500" has none to show
const symbol = free.textContent.trim()[0];
const digits = free.textContent.includes('.') ? 2 : 0;
const read = element =>
  Math.round(Number(element.textContent.replace(/[^\d.]/g, '')) * 100);
const money = cents =>
  (cents < 0 ? '-' : '') +
  symbol +
  (Math.abs(cents) / 100).toLocaleString('en-GB', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

// "€37.07 unassigned" becomes zero
const placeButton = split.querySelector('button');
const laterAtFirst = read(later);
const freeAtFirst = read(free);
placeButton.addEventListener('click', () => {
  const placed = split.classList.toggle('placed');
  later.textContent = money(laterAtFirst + (placed ? freeAtFirst : 0));
  free.textContent = money(placed ? 0 : freeAtFirst);
  // The page holds both lines: the one for now, and the one for later
  const line = split.querySelector('[data-free-says]');
  [line.textContent, line.dataset.freeSays] = [
    line.dataset.freeSays,
    line.textContent,
  ];
  placeButton.textContent = placed ? 'Undo' : 'Put it in rainy days';
});

// "Go on, buy something." The last pot is the one that helps the others out
const pots = [...document.querySelectorAll('[data-pot]')].map(amount => ({
  id: amount.dataset.pot,
  name: amount.parentElement.firstChild.textContent.trim(),
  amount,
  atFirst: read(amount),
  left: read(amount),
}));
const helper = pots.at(-1);
const says = document.querySelector('[data-says]');
const cover = document.querySelector('[data-cover]');
const again = document.querySelector('[data-again]');
const nothingYet = says.textContent;

const shortPot = () => pots.find(pot => pot !== helper && pot.left < 0);

function show(message) {
  for (const { amount, left } of pots) {
    amount.textContent = money(left);
    amount.classList.toggle('short', left < 0);
    amount.classList.toggle('empty', left === 0);
  }
  const short = shortPot();
  says.textContent = short
    ? `${short.name} is ${money(-short.left)} short.`
    : message;
  cover.hidden = !short || helper.left < -short.left;
  again.hidden = message === nothingYet;
}

for (const button of document.querySelectorAll('[data-buy]')) {
  button.addEventListener('click', () => {
    const pot = pots.find(({ id }) => id === button.dataset.buy);
    pot.left -= Number(button.dataset.price);
    show(`${money(pot.left)} left for ${pot.name.toLowerCase()}.`);
  });
}
cover.addEventListener('click', () => {
  const short = shortPot();
  helper.left += short.left;
  short.left = 0;
  show(cover.dataset.covered);
});
again.addEventListener('click', () => {
  for (const pot of pots) {
    pot.left = pot.atFirst;
  }
  show(nothingYet);
});
