// What a visitor can press on the home page: handing out the last of the
// money, buying things from a made-up budget, asking an example AI, flipping
// the forecast switch and trying a number of their own. Every amount, name and
// currency is read from the page itself, so this serves the page in euros and
// the one in naira. No tracking, nothing is stored or sent.

const all = selector => [...document.querySelectorAll(selector)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(done => setTimeout(done, calm ? 0 : ms));

const split = document.querySelector('.split');
const freeText = split.querySelector('[data-free]').textContent.trim();
// "€37.07" is in cents, "₦12,500" has none to show
const symbol = freeText[0];
const digits = freeText.includes('.') ? 2 : 0;
const read = element =>
  Math.round(Number(element.textContent.replace(/[^\d.]/g, '')) * 100);
const money = (cents, decimals = digits) =>
  (cents < 0 ? '-' : '') +
  symbol +
  (Math.abs(cents) / 100).toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

handOut();
buySomething();
askTheAi();
refreshPrices();
flipTheForecast();
yourOwnNumber();

// "€37.07 has no place yet." Then payday comes, and it starts again
function handOut() {
  const amounts = {};
  for (const name of ['later', 'spend', 'bills', 'free', 'total']) {
    amounts[name] = split.querySelector(`span[data-${name}], b[data-${name}]`);
  }
  const atFirst = Object.fromEntries(
    Object.entries(amounts).map(([name, element]) => [name, read(element)]),
  );
  const hand = split.querySelector('.hand');
  const says = hand.querySelector('[data-hand-says]');
  const asks = says.textContent.trim();
  const choices = [...hand.querySelectorAll('[data-to]')];
  const payday = hand.querySelector('[data-payday]');
  const share = hand.querySelector('[data-share]');
  const over = hand.querySelector('[data-over]');
  const free = split.querySelector('.bar .free');
  const freeNote = split.querySelector('[data-placed]');
  const waiting = freeNote.textContent;
  let now = { ...atFirst };

  function show(change, message, buttons) {
    now = { ...now, ...change };
    for (const [name, element] of Object.entries(amounts)) {
      element.textContent = money(now[name]);
      split.style.setProperty(`--${name}`, String(now[name] / 100));
    }
    free.classList.toggle('gone', now.free === 0);
    freeNote.textContent = now.free === 0 ? freeNote.dataset.placed : waiting;
    says.textContent = message;
    const focused = hand.contains(document.activeElement);
    for (const button of [...choices, payday, share, over]) {
      button.hidden = !buttons.includes(button);
    }
    // The pressed button is gone: keep someone on a keyboard where they were
    if (focused && buttons.length > 0) {
      buttons[0].focus({ preventScroll: true });
    }
  }

  for (const button of choices) {
    button.addEventListener('click', () => {
      const pot = button.dataset.to;
      show({ [pot]: now[pot] + now.free, free: 0 }, button.dataset.done, [
        payday,
        over,
      ]);
    });
  }
  payday.addEventListener('click', () => {
    const pay = Number(payday.dataset.payday);
    show({ free: pay, total: now.total + pay }, payday.dataset.says, [share]);
  });
  share.addEventListener('click', async () => {
    for (const pot of ['bills', 'spend', 'later']) {
      const part = Number(share.dataset[pot]);
      const isLast = pot === 'later';
      show(
        { [pot]: now[pot] + part, free: now.free - part },
        isLast ? share.dataset.says : says.textContent,
        [isLast ? over : share],
      );
      share.disabled = !isLast;
      if (!isLast) await wait(550);
    }
  });
  over.addEventListener('click', () => show(atFirst, asks, choices));
}

// "Go on, buy something." A pot that runs short can be helped by any other
function buySomething() {
  const pots = all('[data-pot]').map(amount => ({
    id: amount.dataset.pot,
    name: amount.parentElement.firstChild.textContent.trim(),
    amount,
    atFirst: read(amount),
    left: read(amount),
  }));
  const says = document.querySelector('[data-says]:not(button)');
  const helpers = document.querySelector('[data-helpers]');
  const again = document.querySelector('[data-again]');
  const more = document.querySelector('[data-more]');
  const nothingYet = says.textContent;
  let bought = 0;

  function show(message) {
    for (const { amount, left } of pots) {
      amount.textContent = money(left);
      amount.classList.toggle('short', left < 0);
      amount.classList.toggle('empty', left === 0);
    }
    const short = pots.find(pot => pot.left < 0);
    const canHelp = short ? pots.filter(pot => pot.left >= -short.left) : [];
    says.textContent = short
      ? `${short.name} is ${money(-short.left)} short.` +
        (canHelp.length > 0
          ? ` ${helpers.dataset.helpers}:`
          : ` ${helpers.dataset.none}`)
      : message;
    helpers.replaceChildren(
      ...canHelp.map(helper => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = helper.name;
        button.addEventListener('click', () => {
          helper.left += short.left;
          short.left = 0;
          show(
            `${helpers.dataset.covered} ${money(helper.left)} left for ${helper.name.toLowerCase()}.`,
          );
          again.focus({ preventScroll: true });
        });
        return button;
      }),
    );
    helpers.hidden = canHelp.length === 0;
    again.hidden = bought === 0;
    more.hidden = bought < 3 || Boolean(short);
  }

  for (const button of all('[data-buy]')) {
    button.addEventListener('click', () => {
      const pot = pots.find(({ id }) => id === button.dataset.buy);
      pot.left -= Number(button.dataset.price);
      bought += 1;
      show(`${money(pot.left)} left for ${pot.name.toLowerCase()}.`);
    });
  }
  again.addEventListener('click', () => {
    for (const pot of pots) {
      pot.left = pot.atFirst;
    }
    bought = 0;
    show(nothingYet);
  });
}

// The example talk with an AI: the answers are in the page, none is made here
function askTheAi() {
  const chats = all('[data-chat]');
  const asks = all('[data-ask]');

  async function answer(reply) {
    reply.classList.add('thinking');
    reply.classList.add('on');
    await wait(800);
    reply.classList.remove('thinking');
  }

  for (const ask of asks) {
    ask.addEventListener('click', () => {
      for (const other of asks) {
        other.setAttribute('aria-pressed', String(other === ask));
      }
      for (const chat of chats) {
        chat.classList.toggle('on', chat.dataset.chat === ask.dataset.ask);
        for (const later of chat.querySelectorAll('[data-then]')) {
          later.classList.remove('on');
        }
        for (const yes of chat.querySelectorAll('[data-yes]')) {
          yes.disabled = false;
        }
      }
      const chat = chats.find(
        ({ dataset }) => dataset.chat === ask.dataset.ask,
      );
      void answer(chat.querySelector('.reply'));
    });
  }
  for (const yes of all('[data-yes]')) {
    yes.addEventListener('click', () => {
      yes.disabled = true;
      const [me, reply] = yes
        .closest('[data-chat]')
        .querySelectorAll('[data-then]');
      me.classList.add('on');
      void answer(reply);
    });
  }
}

// Every press moves the made-up prices a little, and the total with them
function refreshPrices() {
  const rows = all('[data-quantity]').map(row => ({
    row,
    quantity: Number(row.dataset.quantity),
    close: Number(row.dataset.close),
    rate: Number(row.dataset.rate),
    price: row.querySelector('[data-price]'),
  }));
  const still = all('[data-cash]').reduce((sum, each) => sum + read(each), 0);
  const worth = ({ quantity, rate }, price) =>
    Math.round(quantity * price * rate * 100);
  const say = (element, change, text) => {
    element.textContent = (change > 0 ? '+' : '') + text;
    element.className = change < 0 ? 'down' : 'up';
  };

  document.querySelector('[data-refresh]').addEventListener('click', () => {
    let total = still;
    let before = still;
    for (const each of rows) {
      const { row, close, price } = each;
      const sign = price.textContent[0];
      const now = Number(price.textContent.slice(1));
      const moved = now * (1 + (Math.random() * 1.7 - 0.8) / 100);
      const next = Math.min(close * 1.03, Math.max(close * 0.97, moved));
      const shown = next.toFixed(2);
      price.textContent = sign + shown;
      row.querySelector('[data-worth]').textContent = money(worth(each, shown));
      const percent = (shown / close - 1) * 100;
      say(row.querySelector('[data-day]'), percent, `${percent.toFixed(1)}%`);
      total += worth(each, shown);
      before += worth(each, close);
    }
    document.querySelector('[data-worth-total]').textContent = money(total);
    say(
      document.querySelector('[data-day-total]'),
      total - before,
      `${money(total - before)} today`,
    );
  });
}

// Off when the page opens, so there is something to flip. Without this script
// the section shows the forecast.
function flipTheForecast() {
  const section = document.querySelector('.forecast');
  const flip = section.querySelector('[data-flip]');
  const says = section.querySelector('[data-flip-says]');
  const words = { on: says.textContent, off: says.dataset.off };
  function set(isOn) {
    section.classList.toggle('off', !isOn);
    flip.setAttribute('aria-checked', String(isOn));
    says.textContent = isOn ? words.on : words.off;
  }
  set(false);
  flip.addEventListener('click', () => set(section.classList.contains('off')));
}

// "1,800", "1.800,50" and "1800.5" all mean what people think they mean
function typed(text) {
  const clean = text.replace(/[^\d.,]/g, '');
  const cents = clean.match(/[.,](\d{1,2})$/)?.[1] ?? '';
  const whole = cents ? clean.slice(0, -cents.length - 1) : clean;
  return Number(`${whole.replace(/\D/g, '') || 0}.${cents || 0}`);
}

function yourOwnNumber() {
  const form = document.querySelector('[data-number]');
  const answer = document.querySelector('.answer');
  const day = answer.querySelector('[data-day]');
  const daySays = answer.querySelector('[data-day-says]');
  const out = name => form.querySelector(`[data-${name}]`);

  function work() {
    const bank = Math.min(typed(form.bank.value), 1e12);
    // Slide in steps that suit the size: €10 on €1,800, ₦1,000 on ₦350,000
    const step = 10 ** Math.max(0, Math.floor(Math.log10(bank || 1)) - 2);
    const share = name =>
      Math.min(bank, Math.round((bank * form[name].value) / 100 / step) * step);
    const bills = share('bills');
    const later = share('later');
    const days = Number(form.days.value);
    const left = bank - bills - later;

    out('bills').textContent = money(bills * 100, 0);
    out('later').textContent = money(later * 100, 0);
    out('days').textContent = String(days);
    const isShort = left < 0;
    day.textContent = money(
      Math.floor((isShort ? -left : left / days) * 100),
      isShort ? 0 : digits,
    );
    daySays.textContent = isShort ? daySays.dataset.short : daySays.dataset.ok;
    answer.classList.toggle('is-short', isShort);
    answer.style.setProperty('--bills', String(bills / (bank || 1)));
    answer.style.setProperty('--later', String(later / (bank || 1)));
    answer.style.setProperty(
      '--spend',
      String(Math.max(0, left) / (bank || 1)),
    );
  }

  form.addEventListener('input', work);
  form.addEventListener('submit', event => event.preventDefault());
  work();
}
