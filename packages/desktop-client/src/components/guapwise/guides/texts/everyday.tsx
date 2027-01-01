import { Trans } from 'react-i18next';

import {
  Example,
  GuideLink,
  InNigeria,
  More,
  OnComputer,
  OnPhone,
  OutLink,
  P,
  Points,
  Steps,
  WithoutSync,
  WithSync,
} from '#components/guapwise/guides/GuideText';
import { OWN_SERVER_STEPS_URL } from '#components/guapwise/guides/ownServerSteps';

export function ImportFile() {
  return (
    <>
      <P>
        <Trans>
          Your bank&apos;s website lets you download your payments as a file.
          Take <strong>OFX</strong> or <strong>QFX</strong> if you can, or else{' '}
          <strong>CSV</strong> or <strong>Excel</strong>. Not a PDF.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              Open the account in GuapWise and press <strong>Import</strong>.
            </Trans>
          </li>
          <li>
            <Trans>Choose the file. Nothing is saved yet.</Trans>
          </li>
          <li>
            <Trans>
              Check two or three payments: date, name, and a minus for money you
              spent.
            </Trans>
          </li>
          <li>
            <Trans>
              Press the <strong>Import</strong> button at the bottom.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>Save the file on your phone.</Trans>
          </li>
          <li>
            <Trans>
              Open the account, tap its name at the top and choose{' '}
              <strong>Import a bank file</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Check two or three payments: date, name, and a minus for money you
              spent.
            </Trans>
          </li>
          <li>
            <Trans>
              Tap <strong>Import</strong> at the bottom.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <InNigeria>
        <More title={<Trans>Banks in Nigeria</Trans>}>
          <Points>
            <li>
              <Trans>
                <strong>Kuda:</strong> tap your profile picture, then Statements
                &amp; Reports. Pick the dates and Excel. It comes by email.
              </Trans>
            </li>
            <li>
              <Trans>
                <strong>GTBank:</strong> in internet banking, open My Account,
                then Account Statement. Export it as Excel.
              </Trans>
            </li>
            <li>
              <Trans>
                <strong>Only a PDF?</strong> OPay sends one, for example. Type
                those payments for now.
              </Trans>
            </li>
          </Points>
        </More>
      </InNigeria>
      <More title={<Trans>Something looks wrong</Trans>}>
        <OnPhone>
          <P>
            <Trans>
              Tap <strong>Change</strong> beside{' '}
              <strong>Something looks wrong?</strong>
            </Trans>
          </P>
        </OnPhone>
        <Points>
          <li>
            <Trans>
              <strong>Dates:</strong> choose another{' '}
              <strong>Date format</strong>. 05/12 is 5 December in Europe, 12
              May in the United States.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Names or amounts missing:</strong> say which column holds
              what, under <strong>Columns</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Money in and out swapped:</strong> tick{' '}
              <strong>Flip amount</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>All in one column:</strong> choose another{' '}
              <strong>Delimiter</strong>, often the semicolon.
            </Trans>
          </li>
        </Points>
        <P>
          <Trans>
            You do this once. GuapWise remembers it for that account.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Will anything count twice?</Trans>}>
        <P>
          <Trans>
            No. GuapWise skips payments it already has. Is the file older than
            the account? Leave the box about keeping your balance ticked.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function ReconcileGuide() {
  return (
    <>
      <P>
        <Trans>
          A quick check: does GuapWise show the same balance as your bank?
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              Open the account and press <strong>Reconcile</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Open the account, tap its name at the top and choose{' '}
              <strong>Reconcile</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <Steps from={2}>
        <li>
          <Trans>Type the balance your bank shows right now.</Trans>
        </li>
        <li>
          <Trans>
            It says <strong>All reconciled!</strong> Press{' '}
            <strong>Lock transactions</strong>. Done.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>Once a week or once a month is plenty.</Trans>
      </P>
      <More title={<Trans>There is a difference</Trans>}>
        <Points>
          <li>
            <Trans>
              <strong>Not cleared yet:</strong> press the small circle on a
              payment once your bank shows it too. Only cleared payments count
              here.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Missing:</strong> add the payment.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>There twice, or wrong:</strong> delete or correct it.
            </Trans>
          </li>
        </Points>
        <P>
          <Trans>
            Cannot find it? <strong>Add the difference</strong> writes one
            correction. For a small amount that is fine.
          </Trans>
        </P>
      </More>
      <More title={<Trans>What does the lock do?</Trans>}>
        <P>
          <Trans>
            It marks payments you checked against your bank. You can still
            change them, but GuapWise asks first.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function MonthsAhead() {
  return (
    <>
      <P>
        <Trans>
          This month is covered and something is still Unassigned? Give it to
          next month already.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              On Budget, press the arrow to the right of the month&apos;s name.
            </Trans>
          </li>
          <li>
            <Trans>
              Assign as usual, by hand or with <strong>Quick fill</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Press <strong>Today</strong> to come back.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              On Budget, swipe the months at the top to the left, or tap the
              next one.
            </Trans>
          </li>
          <li>
            <Trans>
              Assign as usual, by hand or with <strong>Quick fill</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <Example>
        <Trans>
          Your pay of 2,000 comes in on 28 December. Give January its rent and
          food now, and you start the year covered.
        </Trans>
      </Example>
      <More
        title={
          <Trans>Why does this month&apos;s Unassigned go down too?</Trans>
        }
      >
        <P>
          <Trans>
            It is the same money. On a computer,{' '}
            <strong>Set aside for later months</strong> lists what you gave
            away.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I need it back</Trans>}>
        <P>
          <Trans>
            Go to that month and lower the amount. The money is Unassigned
            again.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Can I plan with pay that is still to come?</Trans>}>
        <P>
          <Trans>
            That is what <GuideLink to="forecast">Forecast</GuideLink> is for.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function CreditCards() {
  return (
    <>
      <P>
        <Trans>
          For a card with a balance you pay back. A card that takes the money
          straight from your bank needs no account.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            <strong>Add it</strong> as an account of the type{' '}
            <strong>Credit card</strong>. What you owe gets a minus sign.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Buy something:</strong> enter it in the card&apos;s account,
            with its category.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Pay the card:</strong> a{' '}
            <GuideLink to="transfers">transfer</GuideLink> from your current
            account, without a category.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          <strong>One habit:</strong> only buy what a category can pay for. Then
          the money for the card is always there.
        </Trans>
      </P>
      <Example>
        <Trans>
          Groceries holds 200. You buy food for 50 with the card: Groceries
          holds 150, the card shows -50. You pay the card 50: it is back at 0,
          and Groceries stays at 150.
        </Trans>
      </Example>
      <More title={<Trans>Why did Unassigned go down?</Trans>}>
        <P>
          <Trans>
            What you owe on the card is no longer yours to spend. It waits in
            your bank to pay the card.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I have an old debt to pay off slowly</Trans>}>
        <P>
          <Trans>
            Add the card at 0 for new purchases. Put the old debt in a second
            account of the type <strong>Other debt</strong>. What you pay
            towards it is a transfer with a category. See{' '}
            <GuideLink to="loans">Loans</GuideLink>.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Rules() {
  return (
    <>
      <P>
        <Trans>
          A <strong>rule</strong> sorts payments for you: if the payee is
          Spotify, use Subscriptions. GuapWise makes most of them itself, once
          you have <GuideLink to="sort-transactions">sorted a shop</GuideLink>{' '}
          the same way about three times.
        </Trans>
      </P>
      <OnComputer>
        <P>
          <Trans>To make one yourself:</Trans>
        </P>
        <Steps>
          <li>
            <Trans>
              Select a payment, press <strong>More</strong> and choose{' '}
              <strong>Create rule</strong>. The shop and category are filled in.
            </Trans>
          </li>
          <li>
            <Trans>
              Look at the past payments that fit, and choose whether to change
              those too.
            </Trans>
          </li>
          <li>
            <Trans>
              Press <strong>Save</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <P>
          <Trans>To make one yourself:</Trans>
        </P>
        <Steps>
          <li>
            <Trans>
              Open a payment and tap <strong>Create rule</strong> at the bottom.
              The shop and category are filled in.
            </Trans>
          </li>
          <li>
            <Trans>
              Look at the past payments that fit, and choose whether to change
              those too.
            </Trans>
          </li>
          <li>
            <Trans>
              Tap <strong>Save</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <More title={<Trans>What else can a rule do?</Trans>}>
        <Points>
          <li>
            <Trans>
              <strong>One shop, two purposes:</strong> press{' '}
              <strong>Only for one amount</strong> and type 6.99. Only that
              payment becomes Subscriptions.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>A tidy name:</strong> choose{' '}
              <strong>The bank&apos;s text has</strong>, type CARREFOUR, and
              choose the name to show.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Something special:</strong> <strong>More options</strong>{' '}
              opens the full editor.
            </Trans>
          </li>
        </Points>
      </More>
      <More title={<Trans>It does the wrong thing</Trans>}>
        <OnComputer>
          <P>
            <Trans>
              Open <strong>Settings</strong>, <strong>Rules</strong> and search
              for the shop. Press <strong>Edit</strong>, or tick it and delete
              it.
            </Trans>
          </P>
        </OnComputer>
        <OnPhone>
          <P>
            <Trans>
              Tap <strong>More</strong>, then <strong>Rules</strong>, and search
              for the shop. Tap the rule to change it, or swipe it to the left
              to delete it.
            </Trans>
          </P>
        </OnPhone>
        <P>
          <Trans>Payments that are already sorted stay as they are.</Trans>
        </P>
      </More>
      <More title={<Trans>Two rules fit the same payment</Trans>}>
        <P>
          <Trans>The more precise one wins.</Trans>
        </P>
      </More>
      <More title={<Trans>What are the rules of my bills?</Trans>}>
        <P>
          <Trans>
            Your <GuideLink to="scheduled-bills">scheduled bills</GuideLink>{' '}
            have rules that recognise the payment when it arrives. Leave those
            alone.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Payees() {
  return (
    <>
      <P>
        <Trans>
          A <strong>payee</strong> is who you paid, or who paid you. Banks write
          CARTE 1503 MONOPRIX TLSE. Tidy it once, and your lists are easy to
          read.
        </Trans>
      </P>
      <OnComputer>
        <P>
          <Trans>
            Open <strong>Settings</strong>, <strong>Payees</strong>.
          </Trans>
        </P>
        <Points>
          <li>
            <Trans>
              <strong>Rename:</strong> click the name and type a better one.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Merge:</strong> tick the names of one shop, open the menu
              that says how many are selected, choose <strong>Merge</strong>,
              and pick the name to keep.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Delete:</strong> the payments stay, only without a name.
            </Trans>
          </li>
        </Points>
      </OnComputer>
      <OnPhone>
        <P>
          <Trans>
            Tap <strong>More</strong>, then <strong>Payees</strong>.
          </Trans>
        </P>
        <Points>
          <li>
            <Trans>
              <strong>Rename:</strong> tap the name.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Merge:</strong> tap <strong>Merge</strong> at the top, tap
              every name of the same shop, then <strong>Merge these</strong>.
            </Trans>
          </li>
        </Points>
      </OnPhone>
      <More title={<Trans>GuapWise says two names look alike</Trans>}>
        <P>
          <Trans>
            Press <strong>Have a look</strong>, then <strong>Merge</strong> or{' '}
            <strong>Not the same</strong>. Nothing is ever merged without you.
          </Trans>
        </P>
      </More>
      <More title={<Trans>The long name comes back</Trans>}>
        <P>
          <Trans>
            When you merge, keep the box about your bank ticked. Or make a{' '}
            <GuideLink to="rules">rule</GuideLink>: when the bank&apos;s text
            has MONOPRIX, show Monoprix.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Stop GuapWise from guessing the category</Trans>}>
        <P>
          <Trans>
            On a computer, right-click the payee and choose{' '}
            <strong>Disable learning</strong>. For all of them: the three dots
            at the top, <strong>Category learning settings</strong>.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function FindPayments() {
  return (
    <>
      <P>
        <Trans>
          When did I last go to the dentist? You can find any payment in
          seconds.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              Open <strong>All accounts</strong> in the sidebar.
            </Trans>
          </li>
          <li>
            <Trans>
              Type a shop, an amount, a date or a word in{' '}
              <strong>Search</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Tap <strong>Accounts</strong>, then <strong>All accounts</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Tap the magnifying glass and type a shop, an amount or a word.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <OnComputer>
        <More title={<Trans>Combine conditions</Trans>}>
          <P>
            <Trans>
              <strong>Filter</strong> does that: category is Eating out, amount
              is greater than 50. The total shows beside the balance. To keep
              one, open <strong>Unsaved filter</strong> and choose{' '}
              <strong>Save new filter</strong>.
            </Trans>
          </P>
        </More>
        <More title={<Trans>Payments seem to be gone</Trans>}>
          <P>
            <Trans>
              Look at <strong>View</strong> first. It chooses which dates the
              list shows.
            </Trans>
          </P>
        </More>
        <More title={<Trans>What was behind that amount on Budget?</Trans>}>
          <P>
            <Trans>
              Click it in the <strong>Spent</strong> column.
            </Trans>
          </P>
        </More>
        <More title={<Trans>Find a screen, a category or a guide</Trans>}>
          <P>
            <Trans>
              Press the magnifying glass at the top right, or Ctrl or Cmd and K.
            </Trans>
          </P>
        </More>
      </OnComputer>
      <OnPhone>
        <More title={<Trans>What was behind that amount on Budget?</Trans>}>
          <P>
            <Trans>
              Tap the category, then <strong>Payments</strong>.
            </Trans>
          </P>
        </More>
        <More title={<Trans>Can I combine conditions?</Trans>}>
          <P>
            <Trans>
              On a computer, yes: <strong>Filter</strong> is above the list of
              payments.
            </Trans>
          </P>
        </More>
      </OnPhone>
    </>
  );
}

export function UsualAccounts() {
  return (
    <>
      <P>
        <Trans>
          Note on a category which card you use for it, or where you keep its
          money.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              On Budget, click the category&apos;s row, beside its name.
            </Trans>
          </li>
          <li>
            <Trans>
              Find <strong>Accounts</strong> and press <strong>Add</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Tick the accounts and press <strong>Save</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>On Budget, tap the category.</Trans>
          </li>
          <li>
            <Trans>
              Find <strong>Accounts</strong> and tap <strong>Add</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Tick the accounts and tap <strong>Save</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>
          It is only a reminder. You can still pay from any account.
        </Trans>
      </P>
      <More title={<Trans>What is Still to move?</Trans>}>
        <P>
          <Trans>
            For savings and investments, GuapWise compares what the category has
            with what the account holds.
          </Trans>
        </P>
        <Example>
          <Trans>
            Emergency fund has 900, your savings account holds 750.{' '}
            <strong>Still to move:</strong> 150. Move it at your bank when it
            suits you.
          </Trans>
        </Example>
      </More>
    </>
  );
}

export function LaptopAndPhone() {
  return (
    <>
      <WithSync>
        <P>
          <Trans>
            Sign in with your email on both, and they share one budget. It is
            free while GuapWise is in beta, and there is no password.
          </Trans>
        </P>
        <Steps>
          <li>
            <Trans>
              On the device that has your budget, open <strong>Settings</strong>
              , <strong>General</strong>, and find{' '}
              <strong>Laptop and phone</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Type your email, then the code you get. Your budget goes along.
            </Trans>
          </li>
          <li>
            <Trans>
              On the other device, open the same address, choose{' '}
              <strong>I already use GuapWise</strong> and sign in with the same
              email.
            </Trans>
          </li>
        </Steps>
        <P>
          <Trans>
            No connection? Carry on. Changes arrive once you are online.
          </Trans>
        </P>
        <More title={<Trans>Who can see my budget?</Trans>}>
          <P>
            <Trans>
              Other people who sign in cannot. It is kept on our server in
              Paris. The person who runs GuapWise looks after that server and
              could technically open it, but does not. If you do not want that,
              do not sign in, or use{' '}
              <GuideLink to="own-server">a server of your own</GuideLink>.
            </Trans>
          </P>
        </More>
        <More title={<Trans>How do I stop?</Trans>}>
          <P>
            <Trans>
              In <strong>Settings</strong>, <strong>General</strong>: with{' '}
              <strong>Sign out</strong> you choose whether the budget stays on
              that device. <strong>Delete my account</strong> removes your email
              and budgets from our server, and the copies on your devices stay.
            </Trans>
          </P>
        </More>
        <More title={<Trans>Does it link my bank?</Trans>}>
          <P>
            <Trans>
              No. For that you need{' '}
              <GuideLink to="own-server">a server of your own</GuideLink>.
            </Trans>
          </P>
        </More>
      </WithSync>
      <WithoutSync>
        <P>
          <Trans>
            Each device keeps its own budget, unless both are signed in to the
            same server.
          </Trans>
        </P>
        <P>
          <Trans>
            With <GuideLink to="own-server">your own GuapWise server</GuideLink>
            , open its address on both and sign in. You then see the same budget
            on each, and what you change on one shows up on the other.
          </Trans>
        </P>
        <P>
          <Trans>
            Without one, choose the device you always have with you, and budget
            there.
          </Trans>
        </P>
      </WithoutSync>
    </>
  );
}

export function OwnServer() {
  return (
    <>
      <P>
        <Trans>
          A <strong>server</strong> is a small computer that is always on and
          keeps your budget. It is yours alone: nobody at GuapWise can see it.
        </Trans>
      </P>
      <P>
        <Trans>You get:</Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <GuideLink to="laptop-and-phone">The same budget</GuideLink> on your
            computer and phone.
          </Trans>
        </li>
        <li>
          <Trans>
            <GuideLink to="bring-transactions">Bank linking</GuideLink>, so
            payments arrive by themselves.
          </Trans>
        </li>
        <li>
          <Trans>
            <GuideLink to="connect-ai">Your own AI</GuideLink>, if you want it.
          </Trans>
        </li>
        <li>
          <Trans>
            Live prices for{' '}
            <GuideLink to="investments">shares and funds</GuideLink>.
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          <strong>You do not need one to budget.</strong> You can type your
          payments, or use{' '}
          <GuideLink to="import-file">files from your bank</GuideLink>. You can
          move later.
        </Trans>
      </P>
      <More title={<Trans>What does it take?</Trans>}>
        <Points>
          <li>
            <Trans>
              One or two hours, once. You follow steps and copy commands.
            </Trans>
          </li>
          <li>
            <Trans>
              No money, within the free offer the steps use. That company does
              ask for a payment card, to check you are a real person.
            </Trans>
          </li>
          <li>
            <Trans>
              An update now and then, and a copy of your backups somewhere else.
            </Trans>
          </li>
        </Points>
      </More>
      <More title={<Trans>I want one</Trans>}>
        <P>
          <OutLink to={OWN_SERVER_STEPS_URL}>
            <Trans>Open the full steps (in a new tab)</Trans>
          </OutLink>
        </P>
      </More>
    </>
  );
}
