import { describe, expect, it } from 'vitest';

import { describeCategory, matchesFilter, splitEmoji } from './planUtils';

describe('splitEmoji', () => {
  it('splits a leading emoji from the name', () => {
    expect(splitEmoji('🧠 Claude')).toEqual({ emoji: '🧠', label: 'Claude' });
    expect(splitEmoji('☁️ iCloud+')).toEqual({ emoji: '☁️', label: 'iCloud+' });
  });

  it('keeps flags, skin tones and joined emoji whole', () => {
    for (const emoji of ['🇫🇷', '💇🏽', '👩‍👧', '👩🏽‍💻', '❤️‍🔥', '1️⃣']) {
      expect(splitEmoji(`${emoji} Name`)).toEqual({ emoji, label: 'Name' });
    }
  });

  it('leaves names that start with a number alone', () => {
    expect(splitEmoji('401k')).toEqual({ emoji: null, label: '401k' });
  });

  it('leaves names without an emoji alone', () => {
    expect(splitEmoji('Rent')).toEqual({ emoji: null, label: 'Rent' });
  });
});

describe('describeCategory', () => {
  const base = {
    budgeted: 0,
    spent: 0,
    balance: 0,
    target: null,
  };
  const target = (amount: number, funded: number) => ({
    amount,
    cost: amount,
    funded,
    need: Math.max(0, amount - funded),
    progress: Math.round((funded / amount) * 100),
    isBalance: false,
    dueDay: null,
    dueMonth: null,
    eventually: null,
  });

  it('flags overspending', () => {
    expect(
      describeCategory({ ...base, budgeted: 1000, spent: -1500, balance: -500 })
        .status,
    ).toBe('overspent');
  });

  it('asks nothing of a snoozed target', () => {
    const result = describeCategory({
      ...base,
      budgeted: 2500,
      balance: 2500,
      target: { ...target(10000, 2500), need: 0 },
      isSnoozed: true,
    });
    expect(result.status).toBe('funded');
    expect(result.need).toBe(0);
    expect(result.snoozed).toBe(true);
    expect(matchesFilter('underfunded', result.status, base)).toBe(false);
  });

  it('reports what an underfunded target still needs', () => {
    const result = describeCategory({
      ...base,
      budgeted: 2500,
      balance: 2500,
      target: target(10000, 2500),
    });
    expect(result.status).toBe('underfunded');
    expect(result.need).toBe(7500);
    expect(result.progress).toBe(25);
  });

  it('shows how much of a funded category is left', () => {
    const result = describeCategory({
      ...base,
      budgeted: 1500,
      spent: -500,
      balance: 1000,
    });
    expect(result.status).toBe('funded');
    expect(result.progress).toBe(67);
  });

  it('counts what was carried over in what is left', () => {
    const result = describeCategory({
      ...base,
      budgeted: 40000,
      spent: -45000,
      balance: 15000,
    });
    expect(result.status).toBe('funded');
    expect(result.progress).toBe(25);
  });

  it('treats an untouched category as empty', () => {
    expect(describeCategory(base).status).toBe('empty');
  });

  it('greys a category with nothing left and no target, even after spending', () => {
    const result = describeCategory({
      ...base,
      budgeted: 1000,
      spent: -1000,
      balance: 0,
    });
    expect(result.status).toBe('empty');
    expect(result.isSpent).toBe(true);
    expect(result.progress).toBe(100);
  });

  it('shows a met target that is spent to the last cent as done', () => {
    const spent = { ...base, budgeted: 2000, spent: -2000, balance: 0 };
    const done = describeCategory({ ...spent, target: target(2000, 2000) });
    expect(done.status).toBe('funded');
    expect(done.isSpent).toBe(true);
    expect(done.progress).toBe(100);

    const wantsMore = describeCategory({
      ...spent,
      target: target(3000, 2000),
    });
    expect(wantsMore.status).toBe('underfunded');
    expect(wantsMore.isSpent).toBe(false);
  });

  it('asks a category without a target for its uncovered bills', () => {
    const result = describeCategory({
      ...base,
      budgeted: 500,
      balance: 500,
      bills: -2000,
    });
    expect(result.status).toBe('underfunded');
    expect(result.need).toBe(1500);
    expect(result.forBills).toBe(true);
    expect(result.progress).toBe(25);
    expect(
      describeCategory({ ...base, budgeted: 2000, balance: 2000, bills: -2000 })
        .status,
    ).toBe('funded');
  });

  it('leaves bills to the target when there is one', () => {
    const result = describeCategory({
      ...base,
      budgeted: 2000,
      balance: 2000,
      target: target(2000, 2000),
      bills: -5000,
    });
    expect(result.status).toBe('funded');
    expect(result.forBills).toBe(false);
  });
});

describe('matchesFilter', () => {
  it('shows only categories with money for "available"', () => {
    const numbers = {
      budgeted: 0,
      spent: 0,
      balance: 100,
      target: null,
    };
    expect(matchesFilter('available', 'funded', numbers)).toBe(true);
    expect(
      matchesFilter('available', 'empty', { ...numbers, balance: 0 }),
    ).toBe(false);
  });
});
