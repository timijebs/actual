import { Trans } from 'react-i18next';

import {
  GuideLink,
  InNigeria,
  More,
  OnComputer,
  OnPhone,
  P,
  Points,
  Steps,
} from '#components/guapwise/guides/GuideText';

export function FirstAccount() {
  return (
    <>
      <P>
        <Trans>
          Start with the account you use every day. Have today&apos;s balance
          from your bank ready.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              In the sidebar press <strong>Add account</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Give it a name and choose its <strong>type</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Type the <strong>balance</strong> your bank shows. You owe money
              on it? Use a minus sign.
            </Trans>
          </li>
          <li>
            <Trans>
              Press <strong>Create</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Tap <strong>Accounts</strong>, then + at the top.
            </Trans>
          </li>
          <li>
            <Trans>
              Give it a name and choose its <strong>type</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Type the <strong>balance</strong> your bank shows. You owe money
              on it? Use a minus sign.
            </Trans>
          </li>
          <li>
            <Trans>
              Tap <strong>Create</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>Then add the others: savings, cash, everything you have.</Trans>
      </P>
      <More title={<Trans>It asks how I want to add it</Trans>}>
        <P>
          <Trans>
            <strong>Create a local account</strong> means you type the balance
            yourself. <strong>Link a bank</strong> lets your bank send the
            payments (
            <GuideLink to="bring-transactions">how that works</GuideLink>).
          </Trans>
        </P>
      </More>
      <More title={<Trans>Which type?</Trans>}>
        <P>
          <Trans>
            Money you live from is a budget account: current account, savings,
            cash, credit card. Loans, investments and property are loan or
            tracking accounts. An account cannot change sides later (
            <GuideLink to="accounts">why</GuideLink>).
          </Trans>
        </P>
      </More>
      <More title={<Trans>The balance does not match my bank</Trans>}>
        <P>
          <Trans>
            Use <strong>Reconcile</strong>. It shows the difference and helps
            you find it (<GuideLink to="reconcile">how</GuideLink>).
          </Trans>
        </P>
      </More>
    </>
  );
}

export function BringTransactions() {
  return (
    <>
      <P>
        <Trans>Three ways to get your payments in. You can mix them.</Trans>
      </P>
      <InNigeria>
        <P>
          <Trans>
            Nigerian banks cannot be linked yet, only banks in Europe.
          </Trans>
        </P>
      </InNigeria>
      <OnComputer>
        <Points>
          <li>
            <Trans>
              <strong>Link a bank:</strong> new payments arrive by themselves.
              Needs <GuideLink to="own-server">your own server</GuideLink>.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Import a file</strong> from your bank&apos;s website (
              <GuideLink to="import-file">how</GuideLink>).
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Type them in:</strong> open the account and press{' '}
              <strong>Add transaction</strong>.
            </Trans>
          </li>
        </Points>
      </OnComputer>
      <OnPhone>
        <Points>
          <li>
            <Trans>
              <strong>Link a bank:</strong> new payments arrive by themselves.
              Needs <GuideLink to="own-server">your own server</GuideLink>, and
              is easiest on a computer.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Import a file</strong> from your bank&apos;s website (
              <GuideLink to="import-file">how</GuideLink>).
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Type them in:</strong> tap the gold +.
            </Trans>
          </li>
        </Points>
      </OnPhone>
      <More title={<Trans>How do I link a bank?</Trans>}>
        <Steps>
          <li>
            <Trans>
              On a computer, press <strong>Add account</strong>, then{' '}
              <strong>Link a bank</strong>. Already have the account? Open it
              and press <strong>Link bank</strong>.
            </Trans>
          </li>
          <li>
            <Trans>Choose your country and your bank.</Trans>
          </li>
          <li>
            <Trans>
              Sign in on your bank&apos;s own page and approve, within an hour.
            </Trans>
          </li>
          <li>
            <Trans>
              Choose which account each one belongs to and press{' '}
              <strong>Link and sync</strong>.
            </Trans>
          </li>
        </Steps>
      </More>
      <More title={<Trans>Is that safe?</Trans>}>
        <P>
          <Trans>
            GuapWise can only read. It cannot move money, and it never sees your
            bank password. The permission runs out after a while, often 90 to
            180 days, and GuapWise warns you (
            <GuideLink to="bank-link-ends">what to do then</GuideLink>).
          </Trans>
        </P>
      </More>
      <More title={<Trans>Older payments, and my balance</Trans>}>
        <P>
          <Trans>
            The balance you typed already holds everything up to that day. So
            type only what you pay from now on. For an older file, leave the box
            about keeping your balance ticked.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function SortTransactions() {
  return (
    <>
      <P>
        <Trans>
          Give each payment a category, and your spending shows up against your
          plan.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>Open an account and click a payment.</Trans>
          </li>
          <li>
            <Trans>
              Click its <strong>Category</strong>.
            </Trans>
          </li>
          <li>
            <Trans>Pick one, or type a few letters to find it.</Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>Open an account and tap a payment.</Trans>
          </li>
          <li>
            <Trans>
              Tap <strong>Category</strong> and pick one.
            </Trans>
          </li>
          <li>
            <Trans>Save.</Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>
          GuapWise learns. Sort a shop the same way a few times, and it does it
          for you.
        </Trans>
      </P>
      <More title={<Trans>Many at once</Trans>}>
        <OnComputer>
          <P>
            <Trans>
              Click one, hold <strong>Shift</strong> and click another. Then
              press <strong>Categorize</strong> in the bar at the bottom.
            </Trans>
          </P>
        </OnComputer>
        <OnPhone>
          <P>
            <Trans>
              Press and hold one payment, tap the others, then tap the pencil
              and choose <strong>Category</strong>.
            </Trans>
          </P>
        </OnPhone>
      </More>
      <More title={<Trans>My pay, or money I moved</Trans>}>
        <P>
          <Trans>
            Pay and other money in is income: it goes to Unassigned. Money
            between your own accounts is a{' '}
            <GuideLink to="transfers">transfer</GuideLink>, not spending.
          </Trans>
        </P>
      </More>
      <More title={<Trans>How far back should I go?</Trans>}>
        <P>
          <Trans>The last month or two is plenty.</Trans>
        </P>
      </More>
    </>
  );
}

export function FirstBudget() {
  return (
    <>
      <P>
        <Trans>
          Now you decide what your money is for. <strong>Unassigned</strong> is
          what you have to give out.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              Start with what is due before your next pay: rent, bills, food.
            </Trans>
          </li>
          <li>
            <Trans>
              Click the <strong>Assigned</strong> amount of a category, type a
              number, press Enter.
            </Trans>
          </li>
          <li>
            <Trans>
              Give the rest to savings, rare costs or fun, until Unassigned is
              0.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Start with what is due before your next pay: rent, bills, food.
            </Trans>
          </li>
          <li>
            <Trans>
              Tap the amount beside a category and type what it gets.
            </Trans>
          </li>
          <li>
            <Trans>
              Give the rest to savings, rare costs or fun, until Unassigned is
              0.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>
          <strong>Too much at once?</strong> Do bills and food today. The rest
          can wait a week.
        </Trans>
      </P>
      <More title={<Trans>What do the numbers mean?</Trans>}>
        <Points>
          <li>
            <Trans>
              <strong>Assigned:</strong> what you gave the category this month.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Spent:</strong> what went out of it.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Available:</strong> what it holds now. Look here before
              you buy something.
            </Trans>
          </li>
        </Points>
      </More>
      <More title={<Trans>Is it this much work every month?</Trans>}>
        <P>
          <Trans>
            No. Next month, <strong>Quick fill</strong> can copy last month or
            your usual spending in one go.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function ScheduledBills() {
  return (
    <>
      <P>
        <Trans>
          Tell GuapWise once about rent, subscriptions and your pay. You then
          see what is coming.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              Open the account it is paid from and press{' '}
              <strong>Add transaction</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Click the <strong>Date</strong>, pick the next one, and set{' '}
              <strong>Repeat</strong> below the calendar.
            </Trans>
          </li>
          <li>
            <Trans>
              Fill in who, the category and the amount, then{' '}
              <strong>Save</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Tap <strong>More</strong>, then <strong>Bills and repeats</strong>
              , then +.
            </Trans>
          </li>
          <li>
            <Trans>
              Fill in the amount, who it is paid to, the account and how often.
            </Trans>
          </li>
          <li>
            <Trans>
              Tap <strong>Save</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <More title={<Trans>What happens on the day?</Trans>}>
        <P>
          <Trans>
            With a linked bank, GuapWise matches the real payment to the bill,
            so nothing counts twice.
          </Trans>
        </P>
        <P>
          <Trans>
            It missed one? Open the bill, choose <strong>Already paid</strong>{' '}
            and pick the payment.
          </Trans>
        </P>
      </More>
      <More title={<Trans>How do I change or skip one?</Trans>}>
        <OnComputer>
          <P>
            <Trans>
              In the account, click it under{' '}
              <strong>Scheduled transactions</strong>:{' '}
              <strong>Enter now</strong>, <strong>Skip next</strong>, change or
              delete.
            </Trans>
          </P>
        </OnComputer>
        <OnPhone>
          <P>
            <Trans>
              Tap it under <strong>Bills and repeats</strong> to change it.
            </Trans>
          </P>
        </OnPhone>
      </More>
    </>
  );
}

export function WeeklyFive() {
  return (
    <>
      <P>
        <Trans>
          A budget works best as a small habit. Once a week, five minutes:
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            <strong>Bring in</strong> new payments.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Sort</strong> what has no category.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Cover</strong> what is{' '}
            <GuideLink to="overspending">red</GuideLink>.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Assign</strong> new money.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Look ahead:</strong> the <strong>Needs money</strong> filter
            shows what is short.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          <strong>Tip:</strong> tie it to something you already do, like Sunday
          coffee.
        </Trans>
      </P>
      <More title={<Trans>I skipped a week, or a month</Trans>}>
        <P>
          <Trans>Nothing breaks. Do the same five steps and carry on.</Trans>
        </P>
      </More>
    </>
  );
}
