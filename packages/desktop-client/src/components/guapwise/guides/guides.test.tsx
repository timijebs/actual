import { MemoryRouter } from 'react-router';

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, renderHook } from '@testing-library/react';

import { GUIDE_IDS, nextGuide } from './guideIds';
import { guidesForScreen } from './guidesForScreen';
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
  /ynab|you need a budget|ready to assign|auto-?assign|underfunded|snooz|age of money|cost to be me|recent moves|every (dollar|euro|pound|cent)|roll with|embrace your|true expenses|\ba job\b/i;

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
    const { result } = renderHook(() => ({
      info: useGuideInfo(),
      levels: useLevelInfo(),
      words: useWords(),
      stuck: useStuck(),
      cards: useFirstMonthTexts(),
      desktop: useShowMeSteps(false),
      phone: useShowMeSteps(true),
    }));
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
