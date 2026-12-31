// The two things a visitor can press on the home page: placing the last euros,
// and buying something from a made-up budget. No tracking, nothing is stored.

const euros = cents =>
  (cents < 0 ? '-€' : '€') +
  (Math.abs(cents) / 100).toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// "€37.07 unassigned" becomes zero
const split = document.querySelector('.split');
const placeButton = split.querySelector('button');
placeButton.addEventListener('click', () => {
  const placed = split.classList.toggle('placed');
  split.querySelector('[data-later]').textContent = placed
    ? '€3,257.07'
    : '€3,220.00';
  split.querySelector('[data-free]').textContent = placed ? '€0.00' : '€37.07';
  // The page holds both lines: the one for now, and the one for later
  const line = split.querySelector('[data-free-says]');
  [line.textContent, line.dataset.freeSays] = [
    line.dataset.freeSays,
    line.textContent,
  ];
  placeButton.textContent = placed ? 'Undo' : 'Put it in rainy days';
});

// "Go on, buy something."
const start = { eat: 16574, fun: 6793, clo: 1924, lap: 77000 };
const names = {
  eat: 'Eating out',
  fun: 'Films and gigs',
  clo: 'Clothes',
};
let left = { ...start };
const says = document.querySelector('[data-says]');
const cover = document.querySelector('[data-cover]');
const again = document.querySelector('[data-again]');

const shortPot = () => Object.keys(names).find(pot => left[pot] < 0);

function show(message) {
  for (const [pot, cents] of Object.entries(left)) {
    const amount = document.querySelector(`[data-pot="${pot}"]`);
    amount.textContent = euros(cents);
    amount.classList.toggle('short', cents < 0);
    amount.classList.toggle('empty', cents === 0);
  }
  const short = shortPot();
  says.textContent = short
    ? `${names[short]} is ${euros(-left[short])} short.`
    : message;
  cover.hidden = !short || left.lap < -left[short];
  again.hidden = message === 'Nothing bought yet.';
}

for (const button of document.querySelectorAll('[data-buy]')) {
  button.addEventListener('click', () => {
    const pot = button.dataset.buy;
    left[pot] -= Number(button.dataset.price);
    show(`${euros(left[pot])} left for ${names[pot].toLowerCase()}.`);
  });
}
cover.addEventListener('click', () => {
  const short = shortPot();
  left.lap += left[short];
  left[short] = 0;
  show('Covered. The laptop waits a little longer.');
});
again.addEventListener('click', () => {
  left = { ...start };
  show('Nothing bought yet.');
});
