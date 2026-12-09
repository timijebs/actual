import { ynabGoalToTarget, ynabGoalToTemplates } from './ynab5-targets';

const none = {
  goal_needs_whole_amount: null,
  goal_cadence: null,
  goal_cadence_frequency: null,
  goal_day: null,
  goal_target_month: null,
  goal_creation_month: null,
};

describe('ynabGoalToTemplates', () => {
  it('ignores categories without a target', () => {
    expect(
      ynabGoalToTemplates({ ...none, goal_type: null, goal_target: null }),
    ).toEqual([]);
  });

  it('turns a monthly "set aside another" target into a fixed amount', () => {
    expect(
      ynabGoalToTemplates({
        ...none,
        goal_type: 'NEED',
        goal_target: 21600,
        goal_needs_whole_amount: true,
        goal_cadence: 1,
        goal_cadence_frequency: 1,
      }),
    ).toEqual([
      { directive: 'template', priority: 0, type: 'simple', monthly: 21.6 },
    ]);
  });

  it('turns a monthly "refill up to" target into an up-to amount', () => {
    expect(
      ynabGoalToTemplates({
        ...none,
        goal_type: 'NEED',
        goal_target: 30000,
        goal_cadence: 1,
        goal_cadence_frequency: 1,
      }),
    ).toEqual([
      {
        directive: 'template',
        priority: 0,
        type: 'simple',
        limit: { amount: 30, hold: false, period: 'monthly' },
      },
    ]);
  });

  it('keeps a balance-by-date target as a save-by template', () => {
    expect(
      ynabGoalToTemplates({
        ...none,
        goal_type: 'TBD',
        goal_target: 3500000,
        goal_target_month: '2028-01-01',
      }),
    ).toEqual([
      {
        directive: 'template',
        priority: 0,
        type: 'by',
        amount: 3500,
        month: '2028-01',
      },
    ]);
  });

  it('keeps a balance target with no date as a long-term goal', () => {
    expect(
      ynabGoalToTemplates({ ...none, goal_type: 'TB', goal_target: 4000000 }),
    ).toEqual([{ type: 'goal', directive: 'goal', amount: 4000 }]);
  });

  it('turns a weekly target into a repeating amount from the first weekday', () => {
    expect(
      ynabGoalToTemplates({
        ...none,
        goal_type: 'NEED',
        goal_target: 10000,
        goal_cadence: 2,
        goal_cadence_frequency: 1,
        goal_day: 5,
        goal_creation_month: '2026-12-01',
      }),
    ).toEqual([
      {
        directive: 'template',
        priority: 0,
        type: 'periodic',
        amount: 10,
        period: { period: 'week', amount: 1 },
        starting: '2026-12-04',
      },
    ]);
  });

  it('turns a yearly target into a yearly save-by template', () => {
    expect(
      ynabGoalToTemplates({
        ...none,
        goal_type: 'NEED',
        goal_target: 120000,
        goal_cadence: 13,
        goal_cadence_frequency: 1,
        goal_target_month: '2027-06-01',
      }),
    ).toEqual([
      {
        directive: 'template',
        priority: 0,
        type: 'by',
        amount: 120,
        month: '2027-06',
        annual: true,
        repeat: 1,
      },
    ]);
  });

  it('skips debt targets', () => {
    expect(
      ynabGoalToTemplates({ ...none, goal_type: 'DEBT', goal_target: 5000 }),
    ).toEqual([]);
  });
});

describe('ynabGoalToTarget start month', () => {
  const monthly = {
    ...none,
    goal_type: 'NEED' as const,
    goal_target: 50000,
    goal_needs_whole_amount: true,
    goal_cadence: 1,
    goal_cadence_frequency: 1,
  };

  it('starts a target in the month YNAB created it', () => {
    // Set in January while it is still December: nothing before January.
    expect(
      ynabGoalToTarget(
        { ...monthly, goal_creation_month: '2027-01-01' },
        '2026-12',
      ),
    ).toMatchObject({ cadence: 'monthly', amount: 5000, from: '2027-01' });
  });

  it('leaves the start open when YNAB gives no creation month', () => {
    const target = ynabGoalToTarget(monthly, '2026-12');
    expect(target).toMatchObject({ cadence: 'monthly', amount: 5000 });
    expect(target?.from).toBeUndefined();
  });

  it('gives nothing for a category without a target', () => {
    expect(
      ynabGoalToTarget(
        {
          ...none,
          goal_type: null,
          goal_target: 0,
          goal_creation_month: '2027-01-01',
        },
        '2026-12',
      ),
    ).toBeNull();
  });
});
