import { MemoryRouter } from 'react-router';

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, renderHook } from '@testing-library/react';

import { TestProviders } from '#mocks';

import { GUIDE_IDS, nextGuide } from './guideIds';
import type { GuideId } from './guideIds';
import { guidesForScreen } from './guidesForScreen';
import { GuideCountry, GuideSync } from './GuideText';
import { matchesSearch } from './matchesSearch';
import { GUIDE_TARGETS, useShowMeSteps } from './showMe';
import { useStuck } from './stuck';
import { useFirstMonthTexts } from './useFirstMonthTexts';
import { GUIDE_BODIES, useGuideInfo, useLevelInfo } from './useGuides';
import { parseGuidesRead } from './useGuidesRead';
import { useWords } from './words';

/**
 * Words that belong to another app, or are too close to its slogans. They
 * never appear in GuapWise.
 */
const NOT_OURS =
  /ynab|you need a budget|ready to assign|auto-?assign|underfunded|snooz|age of money|cost to be me|recent moves|money moves|every (dollar|euro|pound|cent)|roll with|embrace your|true expenses|\ba job\b/i;

/** Bold words that stress something, and are not on a button. */
const EMPHASIS = new Set([
  'before',
  'for',
  'category',
  'account',
  'target',
  'transfer',
  'rule',
  'payee',
  'server',
  'now',
  'red',
  'red amount',
  'change',
  'copy',
  'balance',
  'type',
  'in your accounts today',
  'Assign',
  'Sort',
  'Bring in',
  'Cover',
  'Look ahead',
  'OFX',
  'QFX',
  'CSV',
  'Excel',
  'Import a file',
  'Add it',
  // Written with more words on the screen, or by the server
  'Market change',
  'Asset',
  'You do not need one to budget.',
]);

const screens = (() => {
  const root = join(__dirname, '../..');
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file) && !/guides\/|\.test\./.test(file))
    .map(file => readFileSync(join(root, file), 'utf8'))
    .join('\n')
    .replace(/\s+/g, ' ')
    .toLowerCase();
})();

/** Is this the whole text of something in the screens? */
function isOnScreen(name: string) {
  // A name before a colon is a name too
  return [
    `'${name}'`,
    `"${name}"`,
    `> ${name} <`,
    `>${name}<`,
    `> ${name}: <`,
    `>${name}:<`,
  ].some(each => screens.includes(each.toLowerCase()));
}

describe('the guides', () => {
  it.each(GUIDE_IDS)('%s has a text of its own, in our own words', id => {
    const Body = GUIDE_BODIES[id];
    const { container } = render(<Body />, { wrapper: MemoryRouter });
    expect(container.textContent?.length).toBeGreaterThan(200);
    expect(container.textContent).not.toMatch(NOT_OURS);
    // A value or tag that was left in the text
    expect(container.textContent).not.toMatch(/undefined|<\/?\d|\{\{|—/);
  });

  it('say the same in titles, words, answers, steps and cards', () => {
    const { result } = renderHook(
      () => ({
        info: useGuideInfo(),
        levels: useLevelInfo(),
        words: useWords(),
        stuck: useStuck(),
        cards: useFirstMonthTexts(),
        desktop: useShowMeSteps(false),
        phone: useShowMeSteps(true),
      }),
      { wrapper: TestProviders },
    );
    // The search words may name what people used to call things
    expect(JSON.stringify(result.current)).not.toMatch(NOT_OURS);
    const { words } = result.current;
    expect(new Set(words.map(each => each.word)).size).toBe(words.length);
  });

  it('lead from the first to the last', () => {
    expect(new Set(GUIDE_IDS).size).toBe(GUIDE_IDS.length);
    expect(nextGuide('what-a-budget-is')).toBe('money-by-purpose');
    expect(nextGuide('accounts')).toBe('money-with-a-purpose');
    expect(nextGuide('connect-ai')).toBeNull();
  });

  it('only remembers guides that exist', () => {
    expect(parseGuidesRead('["targets","gone",4]')).toEqual(['targets']);
    expect(parseGuidesRead('oops')).toEqual([]);
    expect(parseGuidesRead(undefined)).toEqual([]);
  });

  it('are found by simple words, accents and all', () => {
    expect(matchesSearch('Bänk  link', 'Link your bank')).toBe(true);
    expect(matchesSearch('bank loan', 'Link your bank')).toBe(false);
  });
});

describe.each([
  { device: 'a computer', width: 1400, country: null, sync: false },
  { device: 'a phone', width: 390, country: null, sync: false },
  { device: 'a phone in Nigeria', width: 390, country: 'NG' as const },
  { device: 'a computer that can sign in', width: 1400, sync: true },
  { device: 'a phone that can sign in', width: 390, sync: true },
])('a guide on $device', ({ width, country = null, sync = false }) => {
  const before = window.innerWidth;
  beforeEach(() => {
    window.innerWidth = width;
  });
  afterEach(() => {
    window.innerWidth = before;
  });

  function read(id: GuideId) {
    const Body = GUIDE_BODIES[id];
    return render(
      <GuideCountry value={country}>
        <GuideSync value={sync}>
          <Body />
        </GuideSync>
      </GuideCountry>,
      { wrapper: MemoryRouter },
    ).container;
  }
  const countWords = (element: Element) =>
    [...element.childNodes]
      .map(node => node.textContent)
      .join(' ')
      .split(/\s+/).length;

  it.each(GUIDE_IDS)('%s says the main thing in a few lines', id => {
    // A copy: React wants its own page back as it left it
    const container = read(id).cloneNode(true) as HTMLElement;
    const folded = [...container.querySelectorAll('details')];
    for (const each of folded) {
      expect(countWords(each), each.textContent ?? '').toBeLessThan(95);
      each.remove();
    }
    expect(countWords(container)).toBeGreaterThan(15);
    expect(countWords(container)).toBeLessThan(115);
  });

  it.each(GUIDE_IDS)('%s names buttons as the screens do', id => {
    const names = [...read(id).querySelectorAll('strong')].map(
      each => each.textContent ?? '',
    );
    const unknown = names.filter(
      name => !/[:?]$/.test(name) && !EMPHASIS.has(name) && !isOnScreen(name),
    );
    expect(unknown).toEqual([]);
  });
});

it('Nigeria has lines of its own, for Nigeria only', () => {
  const Body = GUIDE_BODIES['import-file'];
  const read = (country: 'NG' | null) =>
    render(
      <GuideCountry value={country}>
        <Body />
      </GuideCountry>,
      { wrapper: MemoryRouter },
    ).container.textContent;
  expect(read('NG')).toContain('Kuda');
  expect(read(null)).not.toContain('Kuda');
});

describe('Show me', () => {
  it('points at things that exist in the screens', () => {
    const root = join(__dirname, '../..');
    const source = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter(file => /\.tsx$/.test(file) && !file.includes('guides/'))
      .map(file => readFileSync(join(root, file), 'utf8'))
      .join('\n');
    for (const selector of Object.values(GUIDE_TARGETS)) {
      for (const [, mark] of selector.matchAll(/data-guide="([^"]+)"/g)) {
        const isThere =
          source.includes(`data-guide="${mark}"`) ||
          source.includes(`guide="${mark}"`) ||
          source.includes(`'data-guide': '${mark}'`) ||
          (mark === 'category-name' && source.includes(`'${mark}'`)) ||
          (mark.startsWith('insights-') &&
            source.includes('data-guide={`insights-'));
        expect(isThere, mark).toBe(true);
      }
    }
  });
});

describe('help on each screen', () => {
  it('offers guides that fit', () => {
    expect(guidesForScreen({ pathname: '/budget' })[0]).toBe(
      'money-with-a-purpose',
    );
    expect(guidesForScreen({ pathname: '/budget', isForecast: true })[0]).toBe(
      'forecast',
    );
    expect(
      guidesForScreen({ pathname: '/reports', tab: 'age-of-money' })[0],
    ).toBe('buffer-days');
    expect(
      guidesForScreen({ pathname: '/accounts/1', accountFamily: 'loan' })[0],
    ).toBe('loans');
    expect(guidesForScreen({ pathname: '/settings/bank-sync' })[0]).toBe(
      'bring-transactions',
    );
  });

  it('knows the rules and payees screens by both of their addresses', () => {
    for (const start of ['', '/settings']) {
      expect(guidesForScreen({ pathname: `${start}/rules` })[0]).toBe('rules');
      expect(guidesForScreen({ pathname: `${start}/payees` })[0]).toBe(
        'payees',
      );
    }
    expect(guidesForScreen({ pathname: '/accounts/all' })[0]).toBe(
      'find-payments',
    );
  });

  it('always has something to offer', () => {
    for (const pathname of ['/', '/tags', '/settings', '/anything']) {
      expect(guidesForScreen({ pathname }).length).toBeGreaterThan(0);
    }
  });
});
