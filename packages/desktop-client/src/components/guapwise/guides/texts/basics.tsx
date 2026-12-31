import { Trans } from 'react-i18next';

import {
  Example,
  GuideLink,
  H,
  P,
  Points,
} from '#components/guapwise/guides/GuideText';

export function WhatABudgetIs() {
  return (
    <>
      <P>
        <Trans>
          A budget is a plan for the money you have, made before you spend it.
        </Trans>
      </P>
      <P>
        <Trans>
          That is all. It is not a diet, a punishment, or a list of things you
          may not buy. It is you deciding, calmly and in advance, what your
          money is for, so you are not guessing at the end of the month.
        </Trans>
      </P>
      <H>
        <Trans>Two ways to look at money</Trans>
      </H>
      <P>
        <Trans>
          Most people only look backwards: where did it all go? A budget looks
          forwards: where should it go? Looking backwards tells you what
          happened. Looking forwards lets you change it.
        </Trans>
      </P>
      <Example>
        <Trans>
          You earn 2,000 a month. Rent is 700, food about 300, phone and
          internet 40. Write these down first and you can see that 960 is left,
          and choose what it does: some for fun, some for saving, some for the
          car. If you do not write it down, the 960 tends to disappear one
          coffee at a time.
        </Trans>
      </Example>
      <H>
        <Trans>What GuapWise does for you</Trans>
      </H>
      <P>
        <Trans>
          It keeps your accounts, your spending and your plan in one place, and
          shows how much of your money already has a purpose. You do the
          deciding. GuapWise does the adding up.
        </Trans>
      </P>
      <H>
        <Trans>You do not have to get it right</Trans>
      </H>
      <P>
        <Trans>
          Your first month will be rough. That is normal. A rough budget you
          look at beats a perfect one you never open.
        </Trans>
      </P>
    </>
  );
}

export function MoneyByPurpose() {
  return (
    <>
      <P>
        <Trans>
          The usual way to watch money is to check your bank balance. The
          problem is that the balance only says how much you have, not what it
          is for.
        </Trans>
      </P>
      <Example>
        <Trans>
          Your bank shows 1,500. It feels like plenty. But 600 of it is next
          week&apos;s rent, 200 is for a yearly insurance bill in two months,
          and 150 is for the holiday you promised yourself. The money you can
          freely spend is 550, not 1,500.
        </Trans>
      </Example>
      <P>
        <Trans>
          GuapWise asks you to give each part of your money a purpose, called a{' '}
          <strong>category</strong>: Rent, Groceries, Holiday, and so on. Each
          category shows how much it holds. That is the number to trust, not the
          bank balance.
        </Trans>
      </P>
      <H>
        <Trans>Why it helps</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            Before you spend, you ask whether the category has money, not
            whether the bank does. The first question gets you the right answer.
          </Trans>
        </li>
        <li>
          <Trans>
            Big, rare costs stop being surprises. You put a little aside each
            month.
          </Trans>
        </li>
        <li>
          <Trans>
            Saving becomes a category like any other, so it does not get spent
            by accident.
          </Trans>
        </li>
      </Points>
    </>
  );
}

export function FourKinds() {
  return (
    <>
      <P>
        <Trans>
          Almost everything you do with money is one of four things.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Money in.</strong> Pay, benefits, gifts. This is the money
            you hand out to your categories.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Bills you must pay.</strong> Rent, electricity, phone,
            insurance, loan repayments. They come whether or not you feel like
            it.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Everyday spending.</strong> Food, transport, going out. It
            changes from month to month.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Saving for something.</strong> A holiday, an emergency fund,
            a new laptop, a goal in a few years.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>Try this</Trans>
      </H>
      <P>
        <Trans>
          Look at your last month and put every payment in one of these four.
          Bills are often a bit larger than people expect, and everyday spending
          is usually where there is most room to change things.
        </Trans>
      </P>
      <P>
        <Trans>
          Your categories in GuapWise are these same four kinds, split further
          to suit you.
        </Trans>
      </P>
    </>
  );
}

export function CostKinds() {
  return (
    <>
      <P>
        <Trans>
          Costs behave in three ways, and each needs a slightly different plan.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Fixed:</strong> the same amount on the same date, such as
            rent or phone. The easiest to plan. Tell GuapWise about them once
            and it reminds you:{' '}
            <GuideLink to="scheduled-bills">Scheduled bills</GuideLink>.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Variable:</strong> happens often, but the amount changes.
            Groceries, fuel, eating out. Plan a sensible amount and adjust as
            you learn.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Irregular:</strong> rare but large. A car repair, yearly
            insurance, gifts, the dentist. These are the ones that wreck a
            month, so put a little aside every month, long before they arrive.
          </Trans>
        </li>
      </Points>
      <Example>
        <Trans>
          Car insurance is 360 once a year. Paid in one go, it hurts. Put 30 a
          month into a category called Car insurance and, when the bill arrives,
          the money is already there and your month is untouched.
        </Trans>
      </Example>
    </>
  );
}

export function Accounts() {
  return (
    <>
      <P>
        <Trans>
          An <strong>account</strong> is any place that holds money or a debt: a
          current account, savings, the cash in your wallet, a loan you owe.
          GuapWise lists them in the sidebar with their balance.
        </Trans>
      </P>
      <P>
        <Trans>They come in two sorts, and the difference matters.</Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Budget accounts</strong> hold money you plan to spend or
            save: current account, savings, cash, credit card. This is the money
            you give a purpose to.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Loan and tracking accounts</strong> hold things you want to
            see but not budget from, such as investments, a house or a loan.
            They count in your net worth, but add nothing to what you can
            assign.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>Why keep them apart?</Trans>
      </H>
      <P>
        <Trans>
          If your investments counted as spendable money, your budget would tell
          you that you are rich enough for a holiday. Keeping them apart keeps
          the picture honest.
        </Trans>
      </P>
      <H>
        <Trans>Choose the right side when you add one</Trans>
      </H>
      <P>
        <Trans>
          You can change an account&apos;s type later, for example from Current
          account to Savings: right-click it in the sidebar. But an account
          cannot move from the budget side to the tracking side or back. If you
          picked the wrong side, make a new account and delete the old one.
        </Trans>
      </P>
      <H>
        <Trans>Closed an account at your bank?</Trans>
      </H>
      <P>
        <Trans>
          Open it, press the menu (three dots) and choose{' '}
          <strong>Close account</strong>. If there is still money in it,
          GuapWise asks which account it goes to. Everything you did with it
          stays, and you can open it again later. An account without any
          transactions is simply deleted.
        </Trans>
      </P>
    </>
  );
}
