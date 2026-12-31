import { Trans } from 'react-i18next';

import {
  Example,
  GuideLink,
  More,
  OnComputer,
  OnPhone,
  P,
  Points,
} from '#components/guapwise/guides/GuideText';

export function WhatABudgetIs() {
  return (
    <>
      <P>
        <Trans>
          A budget is a plan for the money you have, made{' '}
          <strong>before</strong> you spend it.
        </Trans>
      </P>
      <Example>
        <Trans>
          You earn 2,000 a month. Rent, food and phone take 1,040. Now you can
          see that 960 is left, and choose what it does. Without a plan, it
          disappears one coffee at a time.
        </Trans>
      </Example>
      <P>
        <Trans>You decide. GuapWise does the adding up.</Trans>
      </P>
      <More title={<Trans>Is it not just for people who are strict?</Trans>}>
        <P>
          <Trans>
            No. It is not a diet or a punishment. It only looks forwards (where
            should my money go?) instead of backwards (where did it go?).
          </Trans>
        </P>
      </More>
      <More title={<Trans>What if I get it wrong?</Trans>}>
        <P>
          <Trans>
            You will, in the first month. That is normal. A rough budget you
            look at beats a perfect one you never open.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function MoneyByPurpose() {
  return (
    <>
      <P>
        <Trans>
          Your bank says how much you have. It does not say what it is{' '}
          <strong>for</strong>.
        </Trans>
      </P>
      <Example>
        <Trans>
          Your bank shows 1,500. But 600 is next week&apos;s rent, 200 is for
          insurance and 150 for your holiday. You can really spend 550.
        </Trans>
      </Example>
      <P>
        <Trans>
          In GuapWise each part of your money gets a purpose, called a{' '}
          <strong>category</strong>: Rent, Groceries, Holiday. Before you spend,
          look at the category, not at the bank.
        </Trans>
      </P>
      <More title={<Trans>What else does it change?</Trans>}>
        <Points>
          <li>
            <Trans>
              Big, rare costs stop being surprises, because you put a little
              aside each month.
            </Trans>
          </li>
          <li>
            <Trans>
              Savings are a category too, so they do not get spent by accident.
            </Trans>
          </li>
        </Points>
      </More>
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
            <strong>Money in:</strong> pay, benefits, gifts.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Bills you must pay:</strong> rent, electricity, phone,
            insurance, loans.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Everyday spending:</strong> food, transport, going out.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Saving for something:</strong> a holiday, an emergency fund,
            a new laptop.
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          <strong>Try it:</strong> put each payment of last month in one of
          these four.
        </Trans>
      </P>
      <More title={<Trans>What will I notice?</Trans>}>
        <P>
          <Trans>
            Bills are often larger than people expect. Everyday spending is
            usually where you can change the most.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function CostKinds() {
  return (
    <>
      <P>
        <Trans>Costs behave in three ways.</Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Fixed:</strong> same amount, same date, such as rent.{' '}
            <GuideLink to="scheduled-bills">Tell GuapWise once</GuideLink>.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Variable:</strong> often, but never the same. Groceries,
            fuel. Guess, then adjust.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Irregular:</strong> rare but large. A car repair, gifts, the
            dentist. These wreck a month, so put a little aside every month.
          </Trans>
        </li>
      </Points>
      <Example>
        <Trans>
          Car insurance is 360 once a year. Put 30 a month into Car insurance,
          and when the bill comes the money is already there.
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
          An <strong>account</strong> is any place that holds money or a debt.
          There are two sorts.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Budget accounts:</strong> money you spend or save. Current
            account, savings, cash, credit card.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Loan and tracking accounts:</strong> things you only follow.
            Investments, a house, a loan. They count in your net worth, not in
            your budget.
          </Trans>
        </li>
      </Points>
      <More title={<Trans>Why keep them apart?</Trans>}>
        <P>
          <Trans>
            If your investments counted as money to spend, your budget would say
            you can afford a holiday you cannot.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Can I change the type later?</Trans>}>
        <P>
          <Trans>
            Within the same sort, yes: on a computer, right-click the account in
            the sidebar. From one sort to the other, no. Make a new account and
            close or delete the old one.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I closed an account at my bank</Trans>}>
        <OnComputer>
          <P>
            <Trans>
              Open it, press the menu (three dots) and choose{' '}
              <strong>Close account</strong>.
            </Trans>
          </P>
        </OnComputer>
        <OnPhone>
          <P>
            <Trans>
              Open it, tap its name at the top and choose{' '}
              <strong>Close account</strong>.
            </Trans>
          </P>
        </OnPhone>
        <P>
          <Trans>
            GuapWise asks where any money left in it goes. The payments stay,
            and you can open it again later.
          </Trans>
        </P>
      </More>
    </>
  );
}
