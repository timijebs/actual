import { useTranslation } from 'react-i18next';

import type { FirstMonthPath, FirstMonthStepId } from './firstMonth';

export function useFirstMonthTexts() {
  const { t } = useTranslation();
  const steps: Record<
    FirstMonthStepId,
    { title: string; line: string; when: string }
  > = {
    'what-is': {
      when: t('Day 1'),
      title: t('What a budget really is'),
      line: t('Two minutes of reading: a plan for money you already have.'),
    },
    names: {
      when: t('Day 1'),
      title: t('What things are called here'),
      line: t('You know the idea. These are the new names and buttons.'),
    },
    accounts: {
      when: t('Day 1'),
      title: t('Add your accounts'),
      line: t('Copy the balances your bank shows today.'),
    },
    transactions: {
      when: t('Day 1'),
      title: t('Bring in your transactions'),
      line: t(
        'Link your bank, import a file, or type what you pay from now on.',
      ),
    },
    sort: {
      when: t('Day 2'),
      title: t('Sort your transactions'),
      line: t('Tell GuapWise what each payment was for. Ten is a good start.'),
    },
    categories: {
      when: t('Day 2'),
      title: t('Make the categories yours'),
      line: t('A few are ready for you. Rename, hide or add what you like.'),
    },
    assign: {
      when: t('Day 3'),
      title: t('Give all your money a purpose'),
      line: t('Bring Unassigned down to zero. Bills first, then food.'),
    },
    bills: {
      when: t('Day 4'),
      title: t('Add your regular bills'),
      line: t('Rent, phone, subscriptions. Tell GuapWise once.'),
    },
    targets: {
      when: t('Day 5'),
      title: t('Set a target for what matters most'),
      line: t('Pick three bills or goals and say how much they need.'),
    },
    weekly: {
      when: t('Week 2'),
      title: t('Your first weekly five minutes'),
      line: t('Five small steps that keep it all working.'),
    },
    overspending: {
      when: t('Week 2'),
      title: t('Spent too much somewhere?'),
      line: t('That is normal. Cover it from another category.'),
    },
    later: {
      when: t('Week 3'),
      title: t('Money for later'),
      line: t(
        'Yearly and surprise costs, in small pieces: a target with a date.',
      ),
    },
    insights: {
      when: t('Week 3'),
      title: t('Take a first look at Insights'),
      line: t('See where your money went.'),
    },
    buffer: {
      when: t('Week 4'),
      title: t('Build a buffer'),
      line: t('Even a few Buffer days make a month calmer.'),
    },
    close: {
      when: t('Month end'),
      title: t('Close the month'),
      line: t('Look back for a minute, and change what did not fit.'),
    },
  };
  const paths: Record<FirstMonthPath, { title: string; line: string }> = {
    new: {
      title: t('I have never made a budget'),
      line: t('We start with the basics.'),
    },
    budgeted: {
      title: t('I have budgeted before'),
      line: t('Straight to setting up GuapWise.'),
    },
    switching: {
      title: t('I come from another budgeting app'),
      line: t('What is the same, what is new.'),
    },
  };
  return { steps, paths };
}
