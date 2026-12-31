import { Trans } from 'react-i18next';

import {
  GuideLink,
  H,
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
          An account in GuapWise mirrors a real place where your money lives.
          Start with the one you use every day.
        </Trans>
      </P>
      <P>
        <Trans>
          <strong>Before you start:</strong> open your banking app and look at
          today&apos;s balance.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            In the sidebar press <strong>Add account</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            If GuapWise asks how, choose <strong>Create a local account</strong>{' '}
            to type the balance yourself, or <strong>Link a bank</strong> to let
            your bank send the transactions (
            <GuideLink to="bring-transactions">how that works</GuideLink>).
            Without your own GuapWise server you go straight to the next step.
          </Trans>
        </li>
        <li>
          <Trans>
            Give it a name you will recognise, such as Main account, and choose
            its <strong>type</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Type today&apos;s <strong>balance</strong> exactly as your bank
            shows it. If you owe money on it, use a minus sign.
          </Trans>
        </li>
        <li>
          <Trans>
            Press <strong>Create</strong>.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>Which type?</Trans>
      </H>
      <P>
        <Trans>
          Money you live from is a budget account: current account, savings,
          cash, credit card. Loans, investments and property go under the loan
          and tracking types. Take a second for this one, because an account
          cannot change sides later (
          <GuideLink to="accounts">why there are two sides</GuideLink>).
        </Trans>
      </P>
      <H>
        <Trans>Add them all</Trans>
      </H>
      <P>
        <Trans>
          Savings, cash, everything you have. A budget is most useful when it
          sees all your money.
        </Trans>
      </P>
      <H>
        <Trans>The balance does not match my bank</Trans>
      </H>
      <P>
        <Trans>
          Open the account, press <strong>Reconcile</strong> at the top, and
          type the balance your bank shows. GuapWise tells you the difference
          and helps you find it (
          <GuideLink to="reconcile">how to do that</GuideLink>).
        </Trans>
      </P>
      <OnPhone>
        <Trans>
          Tap <strong>Accounts</strong> in the bottom bar, then + at the top.
        </Trans>
      </OnPhone>
    </>
  );
}

export function BringTransactions() {
  return (
    <>
      <P>
        <Trans>
          Transactions are the separate payments in and out. There are three
          ways to get them into GuapWise. You can mix them.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Link a bank.</strong> The easiest. New payments arrive by
            themselves. It needs your own GuapWise server.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Import a file.</strong> Download a statement from your
            bank&apos;s website (CSV, QIF, OFX or QFX), open the account and
            press <strong>Import</strong> (
            <GuideLink to="import-file">step by step</GuideLink>).
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Type them in.</strong> Fine for cash, or if you like to stay
            close to your spending. Open the account and press{' '}
            <strong>Add transaction</strong>.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>Older payments, and your balance</Trans>
      </H>
      <P>
        <Trans>
          The balance you typed already holds everything up to that day. So type
          in only what you pay from now on. Bringing in older payments with a
          file? Leave the box about keeping your balance ticked, and nothing
          counts twice.
        </Trans>
      </P>
      <H>
        <Trans>Linking a bank</Trans>
      </H>
      <Steps>
        <li>
          <Trans>
            Press <strong>Add account</strong>, then{' '}
            <strong>Link a bank</strong>. For an account you already have, open
            it and press <strong>Link bank</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Choose your country and your bank. Not in the list? Use a file
            instead.
          </Trans>
        </li>
        <li>
          <Trans>
            Your bank&apos;s own page opens. Sign in there and approve, within
            an hour. GuapWise never sees your password.
          </Trans>
        </li>
        <li>
          <Trans>
            Back in GuapWise, choose which account each one belongs to and press{' '}
            <strong>Link and sync</strong>.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>Good to know</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            GuapWise can only read. It cannot move money or pay anything from
            your bank.
          </Trans>
        </li>
        <li>
          <Trans>
            Your bank gives permission for a limited time, often 90 to 180 days.
            GuapWise warns you before it ends (
            <GuideLink to="bank-link-ends">what to do then</GuideLink>).
          </Trans>
        </li>
        <li>
          <Trans>
            A bank can be a day behind, and a payment that is still pending can
            change a little later on. Both are normal.
          </Trans>
        </li>
      </Points>
      <OnPhone>
        <Trans>
          To import a file, open the account, tap its name at the top and choose{' '}
          <strong>Import a bank file</strong>. To type a payment, tap the gold +
          in the bottom bar. Linking a bank is easiest on a computer.
        </Trans>
      </OnPhone>
    </>
  );
}

export function SortTransactions() {
  return (
    <>
      <P>
        <Trans>
          Give each payment a category, so GuapWise knows what it was for. That
          is how your spending shows up against your plan.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>Open an account from the sidebar.</Trans>
        </li>
        <li>
          <Trans>
            Click a transaction to select it, then click its{' '}
            <strong>Category</strong>. A list opens.
          </Trans>
        </li>
        <li>
          <Trans>
            Pick the category, or type a few letters to find it. Missing one?
            Choose <strong>New category</strong> at the top of the list.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>Faster ways</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>Many at once:</strong> click one transaction, hold{' '}
            <strong>Shift</strong> and click another. Everything between them is
            selected. Then press <strong>Categorize</strong> in the bar at the
            bottom.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>It learns.</strong> Sort a shop the same way a few times,
            and GuapWise fills in that category by itself from then on. You can
            also <GuideLink to="rules">make a rule</GuideLink> for it.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>Money that is not spending</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>Pay and other money in:</strong> choose{' '}
            <strong>Inflow</strong>, at the top of the list. It becomes
            Unassigned, waiting for a purpose.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Money moved between your own accounts:</strong> that is a{' '}
            <GuideLink to="transfers">transfer</GuideLink>, not spending.
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          Do not try to sort your whole life. The last month or two is plenty.
        </Trans>
      </P>
      <OnPhone>
        <Trans>Open the account, tap the transaction, then tap Category.</Trans>
      </OnPhone>
    </>
  );
}

export function FirstBudget() {
  return (
    <>
      <P>
        <Trans>
          This is where it comes together. You have accounts, categories and
          money. Now you decide what the money is for.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Open <strong>Budget</strong> and look at <strong>Unassigned</strong>{' '}
            at the top. That is what you have to hand out.
          </Trans>
        </li>
        <li>
          <Trans>
            Think of what must be paid before your next pay day: rent, bills,
            food. Those come first.
          </Trans>
        </li>
        <li>
          <Trans>
            Click the <strong>Assigned</strong> amount of a category, type a
            number and press Enter. Watch Unassigned go down.
          </Trans>
        </li>
        <li>
          <Trans>
            Give what is left to saving, to rare costs or to fun, until the box
            says <strong>Everything is assigned</strong>.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>The three columns</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>Assigned:</strong> what you gave the category this month.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Activity:</strong> what went out of it, or back in, this
            month.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Available:</strong> what it holds right now. Look at this
            one before you buy something.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>Next month goes faster</Trans>
      </H>
      <P>
        <Trans>
          Press <strong>Assign</strong>, then <strong>Quick fill</strong>, and
          choose <strong>Same as last month</strong> or{' '}
          <strong>Usual spending</strong>. If you set{' '}
          <GuideLink to="targets">targets</GuideLink>,{' '}
          <strong>Fund targets</strong> gives each category what it needs. You
          can undo all of it.
        </Trans>
      </P>
      <P>
        <Trans>
          <strong>If it feels like a lot,</strong> start with bills and food
          only. The rest can wait a week.
        </Trans>
      </P>
    </>
  );
}

export function ScheduledBills() {
  return (
    <>
      <P>
        <Trans>
          A <strong>scheduled transaction</strong> is a payment you know is
          coming: rent on the 1st, a subscription every month, your pay.
        </Trans>
      </P>
      <P>
        <Trans>
          Once GuapWise knows about it, you see it as upcoming in the account
          and on its category, so you know which money is already spoken for.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Open the account it is paid from and press{' '}
            <strong>Add transaction</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Click the <strong>Date</strong> and choose the day it is next due.
          </Trans>
        </li>
        <li>
          <Trans>
            Under the calendar, set <strong>Repeat</strong>: every week, every
            month, every year, or a rhythm of your own.
          </Trans>
        </li>
        <li>
          <Trans>
            Fill in who it goes to, the category and the amount, then{' '}
            <strong>Save</strong>.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          It now sits under <strong>Scheduled transactions</strong> at the top
          of the account.
        </Trans>
      </P>
      <H>
        <Trans>When the day comes</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            If your bank is linked, GuapWise matches the real payment to the
            scheduled one, so it is not counted twice.
          </Trans>
        </li>
        <li>
          <Trans>
            Click a scheduled transaction to <strong>Enter now</strong>,{' '}
            <strong>Skip next</strong>, change it or delete it.
          </Trans>
        </li>
      </Points>
      <OnPhone>
        <Trans>
          Tap <strong>More</strong>, then <strong>Bills and repeats</strong>, to
          add and see them.
        </Trans>
      </OnPhone>
    </>
  );
}

export function WeeklyFive() {
  return (
    <>
      <P>
        <Trans>
          A budget works best as a small habit, not a long session. Once a week,
          take five minutes.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            <strong>Bring in</strong> new transactions: sync, import a file or
            type them.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Sort</strong> anything without a category.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Look for red</strong> on Budget and{' '}
            <GuideLink to="overspending">cover it</GuideLink>.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Check Unassigned.</strong> If new money came in, give it a
            purpose.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Look ahead.</strong> Is anything due this week that has no
            money yet? The <strong>Needs money</strong> filter shows you.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          That is all. Pick a day and tie it to something you already do, like
          Sunday coffee.
        </Trans>
      </P>
      <P>
        <Trans>
          <strong>Skipped a week, or a month?</strong> Nothing breaks. Do the
          same five steps and carry on.
        </Trans>
      </P>
    </>
  );
}
