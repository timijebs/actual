import { Trans } from 'react-i18next';

import {
  Example,
  GuideLink,
  H,
  OnPhone,
  OutLink,
  P,
  Points,
  Steps,
} from '#components/guapwise/guides/GuideText';
import { OWN_SERVER_STEPS_URL } from '#components/guapwise/guides/ownServerSteps';

export function ImportFile() {
  return (
    <>
      <P>
        <Trans>
          Every bank lets you download your payments as a file. GuapWise reads
          that file and adds them all at once. It works with any bank and needs
          no server.
        </Trans>
      </P>
      <H>
        <Trans>Get the file</Trans>
      </H>
      <P>
        <Trans>
          On your bank&apos;s website, open the account and look for Export or
          Download near the list of payments. If you can choose, take{' '}
          <strong>OFX</strong> or <strong>QFX</strong>: there is nothing to set
          up. Otherwise take <strong>CSV</strong>. QIF works too. A PDF does
          not.
        </Trans>
      </P>
      <H>
        <Trans>Bring it in</Trans>
      </H>
      <Steps>
        <li>
          <Trans>
            Open the same account in GuapWise and press <strong>Import</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Choose the file. You see its payments first. Nothing is saved yet.
          </Trans>
        </li>
        <li>
          <Trans>
            Look at two or three of them: is the date right, is the name right,
            does money you spent have a minus sign?
          </Trans>
        </li>
        <li>
          <Trans>
            Untick what you do not want, then press the <strong>Import</strong>{' '}
            button at the bottom.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>If something looks wrong</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>Wrong dates:</strong> choose another{' '}
            <strong>Date format</strong>. 05/12 is 5 December in Europe and 12
            May in the United States.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Names or amounts are missing:</strong> under{' '}
            <strong>CSV fields</strong>, say which column of the file holds
            what.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Money in and money out are swapped:</strong> tick{' '}
            <strong>Flip amount</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Everything sits in one column:</strong> choose another{' '}
            <strong>Delimiter</strong>, often the semicolon.
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          You only do this once: GuapWise remembers your choices for that
          account.
        </Trans>
      </P>
      <H>
        <Trans>Will anything count twice?</Trans>
      </H>
      <P>
        <Trans>
          Two files may overlap. GuapWise recognises payments it already has and
          does not add them again. Is the file older than the account? Leave the
          box about keeping your balance ticked.
        </Trans>
      </P>
      <OnPhone>
        <Trans>
          Save the file on your phone first. Then open the account, tap its name
          at the top and choose <strong>Import a bank file</strong>.
        </Trans>
      </OnPhone>
    </>
  );
}

export function ReconcileGuide() {
  return (
    <>
      <P>
        <Trans>
          Reconciling is a short check: does GuapWise show the same balance as
          your bank? If it does, you can trust every number in your budget.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Open the account and press <strong>Reconcile</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Type the balance your bank shows right now, then press{' '}
            <strong>Reconcile</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            If it says <strong>All reconciled!</strong>, press{' '}
            <strong>Lock transactions</strong>. Done.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>If there is a difference</Trans>
      </H>
      <P>
        <Trans>GuapWise tells you how much. Look for the usual causes:</Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Not cleared yet.</strong> The small circle at the end of a
            row says whether your bank has the payment too. Click it once the
            payment shows at your bank. Only cleared payments count here.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Missing.</strong> A payment at your bank that is not in
            GuapWise. Add it.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>There twice, or a wrong amount.</strong> Delete one, or
            correct it.
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          Cannot find it? <strong>Add the difference</strong> writes one
          correction, so that you can carry on. For a small amount that is a
          perfectly good answer. <strong>Stop for now</strong> leaves everything
          as it is.
        </Trans>
      </P>
      <H>
        <Trans>What a lock means</Trans>
      </H>
      <P>
        <Trans>
          A locked payment was checked against your bank. You can still change
          it, but GuapWise asks first, because the balance may stop matching.
        </Trans>
      </P>
      <P>
        <Trans>
          Once a week or once a month is plenty. The more often you do it, the
          fewer payments there are to look through.
        </Trans>
      </P>
      <OnPhone>
        <Trans>
          Open the account, tap its name at the top and choose{' '}
          <strong>Reconcile</strong>.
        </Trans>
      </OnPhone>
    </>
  );
}

export function MonthsAhead() {
  return (
    <>
      <P>
        <Trans>
          All your bills for this month have their money, and there is still
          some Unassigned? You can give it to next month already.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            On Budget, press the arrow to the right of the month&apos;s name.
          </Trans>
        </li>
        <li>
          <Trans>
            Fill the <strong>Assigned</strong> column as usual, by hand or with{' '}
            <strong>Quick fill</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Press <strong>Today</strong> to come back.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          Unassigned goes down in this month too, because it is the same money.
          What you gave to later months is listed under{' '}
          <strong>Set aside for later months</strong>, on the right.
        </Trans>
      </P>
      <Example>
        <Trans>
          It is 28 December and your pay of 2,000 just came in. December is
          done. Give January its rent, 700, and its food, 300. On 1 January you
          start with both already covered.
        </Trans>
      </Example>
      <H>
        <Trans>See two months at once</Trans>
      </H>
      <P>
        <Trans>
          The two small pictures at the top right of Budget show one month, or
          two side by side.
        </Trans>
      </P>
      <H>
        <Trans>Changed your mind?</Trans>
      </H>
      <P>
        <Trans>
          Go to that month and lower the amount. The money is Unassigned again.
          Do this whenever this month turns out more expensive than you thought.
        </Trans>
      </P>
      <P>
        <Trans>
          Want to plan with pay that has not arrived yet? That is what{' '}
          <GuideLink to="forecast">Forecast</GuideLink> is for.
        </Trans>
      </P>
    </>
  );
}

export function CreditCards() {
  return (
    <>
      <P>
        <Trans>
          A card that takes the money from your current account, now or at the
          end of the month, needs no account of its own. This guide is about a
          real credit card, with its own balance that you pay back.
        </Trans>
      </P>
      <H>
        <Trans>Add the card</Trans>
      </H>
      <P>
        <Trans>
          Add an account of the type <strong>Credit card</strong>. Type what you
          owe with a minus sign.
        </Trans>
      </P>
      <P>
        <Trans>
          Unassigned goes down by that amount. That is right: this money is no
          longer yours to spend. It stays in your bank, waiting to pay the card.
        </Trans>
      </P>
      <H>
        <Trans>Buy something with it</Trans>
      </H>
      <P>
        <Trans>
          Enter the purchase in the card&apos;s account, with its category, like
          any other payment. The category goes down straight away, not when you
          pay the card.
        </Trans>
      </P>
      <H>
        <Trans>Pay the card</Trans>
      </H>
      <P>
        <Trans>
          Paying it is a <GuideLink to="transfers">transfer</GuideLink> from
          your current account to the card, without a category. The purchases
          were already counted, so nothing counts twice.
        </Trans>
      </P>
      <Example>
        <Trans>
          Groceries holds 200. You buy food for 50 with the card: Groceries now
          holds 150 and the card shows -50. At the end of the month you move 50
          from your current account to the card. The card is back at 0 and
          Groceries stays at 150.
        </Trans>
      </Example>
      <H>
        <Trans>The one habit that matters</Trans>
      </H>
      <P>
        <Trans>
          Only buy with the card what a category can pay for. Then the money to
          pay the card is always there.
        </Trans>
      </P>
      <H>
        <Trans>An old debt you pay off slowly</Trans>
      </H>
      <P>
        <Trans>
          Is the debt more than you can set aside today? Add the card with a
          balance of 0 for new purchases, and put the old debt in a second
          account of the type <strong>Other debt</strong>. What you pay towards
          it each month is a transfer with a category, such as Card debt. See{' '}
          <GuideLink to="loans">Loans</GuideLink>.
        </Trans>
      </P>
    </>
  );
}

export function Rules() {
  return (
    <>
      <P>
        <Trans>
          A <strong>rule</strong> is an instruction GuapWise follows each time a
          payment comes in: if it looks like this, do that. You can budget for
          years without making one.
        </Trans>
      </P>
      <Example>
        <Trans>
          If the payee is Spotify, set the category to Subscriptions.
        </Trans>
      </Example>
      <H>
        <Trans>Many rules make themselves</Trans>
      </H>
      <P>
        <Trans>
          When you have given the same shop the same category about three times,
          GuapWise makes a rule for it. So for most shops, just{' '}
          <GuideLink to="sort-transactions">sort your payments</GuideLink> and
          leave the rest to it. Sort a shop differently from then on, and the
          rule changes with you.
        </Trans>
      </P>
      <H>
        <Trans>Make one yourself</Trans>
      </H>
      <Steps>
        <li>
          <Trans>
            Open <strong>Settings</strong>, <strong>Rules</strong> and press{' '}
            <strong>Add new rule</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Under <strong>The payee is</strong>, choose the shop.
          </Trans>
        </li>
        <li>
          <Trans>Choose the category its payments go to.</Trans>
        </li>
        <li>
          <Trans>
            Below that you see payments you already have that fit. GuapWise
            leaves them alone, unless you ask it to fill in or change those too.
          </Trans>
        </li>
        <li>
          <Trans>
            Press <strong>Save</strong>. New payments follow the rule from now
            on.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          <strong>Shorter:</strong> select a payment in its account, press{' '}
          <strong>More</strong> and choose <strong>Create rule</strong>. The
          shop and the category are filled in for you. On a phone, open the
          payment: <strong>Create rule</strong> is at the bottom.
        </Trans>
      </P>
      <H>
        <Trans>Good uses</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>One shop, two purposes:</strong> choose Amazon, press{' '}
            <strong>Only for one amount</strong> and type 6.99. That one goes to
            Subscriptions, and you sort everything else from Amazon yourself.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>A tidy name:</strong> choose{' '}
            <strong>The bank&apos;s text has</strong> and type CARREFOUR. Then
            choose the payee name to show, a category, or both. The bank&apos;s
            text is the name exactly as your bank wrote it.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Something special:</strong> <strong>More options</strong>{' '}
            opens the full editor, with other conditions such as the account or
            the memo, and with splits. What you filled in comes along.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>When it does the wrong thing</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            Search for the shop at the top of Rules, or look it up in the list,
            which goes from A to Z. Press <strong>Edit</strong> and change it.
            Or tick the rule and delete it. Payments that are already sorted
            stay as they are, unless you say otherwise.
          </Trans>
        </li>
        <li>
          <Trans>
            When two rules fit the same payment, the more precise one wins:
            GuapWise runs it last. To see that order, choose{' '}
            <strong>As they run</strong> above the list. In the full editor,
            leave <strong>Stage</strong> on Default.
          </Trans>
        </li>
        <li>
          <Trans>
            Your <GuideLink to="scheduled-bills">scheduled bills</GuideLink>{' '}
            have rules too, which recognise the payment when it arrives. They
            are kept apart under <strong>Scheduled bills</strong>. Leave those
            alone.
          </Trans>
        </li>
      </Points>
      <OnPhone>
        <Trans>
          Tap <strong>More</strong>, then <strong>Rules</strong>, then + at the
          top. Tap a rule to change it, or swipe it to the left to delete it.
        </Trans>
      </OnPhone>
    </>
  );
}

export function Payees() {
  return (
    <>
      <P>
        <Trans>
          A <strong>payee</strong> is who you paid, or who paid you. Banks write
          names like CARTE 1503 MONOPRIX TLSE. A few minutes of tidying makes
          your lists easy to read, and helps GuapWise recognise the shop.
        </Trans>
      </P>
      <P>
        <Trans>
          You find them all under <strong>Settings</strong>,{' '}
          <strong>Payees</strong>.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Rename:</strong> click the name and type a better one. It
            changes in every payment.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Merge:</strong> the same shop under two names? Tick them,
            open the menu that says how many payees are selected and choose{' '}
            <strong>Merge</strong>. Then pick the name to keep. Undo brings the
            other names back.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Delete:</strong> for names you do not need. The payments
            stay, only without a name.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>GuapWise points out names that look alike</Trans>
      </H>
      <P>
        <Trans>
          When two names could be the same shop, a line above the list says so.
          Press <strong>Have a look</strong>. For each of them, choose{' '}
          <strong>Merge</strong>, or <strong>Not the same</strong> and GuapWise
          won&apos;t ask about them again. Nothing is ever merged without you.
        </Trans>
      </P>
      <Example>
        <Trans>
          Monoprix, MONOPRIX TOULOUSE and CB MONOPRIX 12/11 become one Monoprix.
        </Trans>
      </Example>
      <H>
        <Trans>Next time, the right name straight away</Trans>
      </H>
      <P>
        <Trans>
          With a linked bank, GuapWise remembers the name you chose. With files,
          the long name can come back in the next one. When you merge, keep the
          box about your bank ticked and that is settled. You can also make a{' '}
          <GuideLink to="rules">rule</GuideLink>: when the bank&apos;s text has
          MONOPRIX, show the name Monoprix.
        </Trans>
      </P>
      <H>
        <Trans>Stop it from guessing</Trans>
      </H>
      <P>
        <Trans>
          At some shops you buy a bit of everything, and no single category is
          right. Right-click that payee and choose{' '}
          <strong>Disable learning</strong>. To switch it off for all of them,
          use the menu at the top (three dots),{' '}
          <strong>Category learning settings</strong>.
        </Trans>
      </P>
      <OnPhone>
        <Trans>
          Tap <strong>More</strong>, then <strong>Payees</strong>. Tap a name to
          change it. To merge, tap <strong>Merge</strong> at the top, tap every
          name of the same shop and then <strong>Merge these</strong>. The
          search helps when the names are far apart.
        </Trans>
      </OnPhone>
    </>
  );
}

export function FindPayments() {
  return (
    <>
      <P>
        <Trans>
          When did I last go to the dentist? What was that payment of 39.90? You
          can find any payment in a few seconds.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Open <strong>All accounts</strong> in the sidebar, or one account if
            you know which it was.
          </Trans>
        </li>
        <li>
          <Trans>
            Type in <strong>Search</strong>: part of a shop&apos;s name, a
            category, an amount, a date or a word from the memo.
          </Trans>
        </li>
        <li>
          <Trans>Empty the box to see everything again.</Trans>
        </li>
      </Steps>
      <H>
        <Trans>More precise: Filter</Trans>
      </H>
      <P>
        <Trans>
          <strong>Filter</strong>, above the list, combines conditions: category
          is Eating out, amount is greater than 50. The total of what you see is
          shown beside the balance. Use a filter often? Open{' '}
          <strong>Unsaved filter</strong> and choose{' '}
          <strong>Save new filter</strong>.
        </Trans>
      </P>
      <H>
        <Trans>Only some months: View</Trans>
      </H>
      <P>
        <Trans>
          <strong>View</strong> chooses which dates the list shows. If payments
          seem to have gone, look here first: it may be set to one month.
        </Trans>
      </P>
      <H>
        <Trans>Jump to anything</Trans>
      </H>
      <P>
        <Trans>
          The magnifying glass at the top right finds a category, an account, a
          screen or a guide from wherever you are. On a keyboard: Ctrl or Cmd
          and K.
        </Trans>
      </P>
      <H>
        <Trans>From Budget</Trans>
      </H>
      <P>
        <Trans>
          Click an amount in the <strong>Spent</strong> column to see the
          payments behind it.
        </Trans>
      </P>
      <OnPhone>
        <Trans>
          Tap <strong>Accounts</strong>, then <strong>All accounts</strong>. The
          magnifying glass beside the balance opens the search.
        </Trans>
      </OnPhone>
    </>
  );
}

export function UsualAccounts() {
  return (
    <>
      <P>
        <Trans>
          Categories say what money is for. Accounts say where it is. They do
          not have to match, and you never need to move money between banks for
          your budget to work.
        </Trans>
      </P>
      <P>
        <Trans>
          Still, it helps to know which card to take out, or which savings
          account a goal is kept in. You can note that on the category.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            On Budget, click a category&apos;s row (not its name). Its details
            open on the right.
          </Trans>
        </li>
        <li>
          <Trans>
            Find <strong>Accounts</strong> and press <strong>Add</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Tick one or more accounts and press <strong>Save</strong>.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          Their names now show beside the category. It is only a reminder: you
          can still pay from any account.
        </Trans>
      </P>
      <H>
        <Trans>Savings and investments</Trans>
      </H>
      <P>
        <Trans>
          With a savings or investment account, GuapWise also compares the two:
          what the category has set aside, and what the account really holds.{' '}
          <strong>Still to move</strong> is what you have planned but not yet
          moved at your bank.
        </Trans>
      </P>
      <Example>
        <Trans>
          Emergency fund has 900 set aside, and your savings account holds 750.
          Still to move: 150. Move it at your bank when it suits you.
        </Trans>
      </Example>
      <OnPhone>
        <Trans>
          Tap the category on Budget. Accounts is in the sheet that opens.
        </Trans>
      </OnPhone>
    </>
  );
}

export function OwnServer() {
  return (
    <>
      <P>
        <Trans>
          A few guides say that something needs your own GuapWise server. Here
          is what that means, and whether you want one.
        </Trans>
      </P>
      <P>
        <Trans>
          Without a server, your budget lives in the browser of one device. A{' '}
          <strong>server</strong> is a small computer that is always on. It
          keeps your budget, and all your devices open it from there. It is
          yours alone: nobody at GuapWise can see it.
        </Trans>
      </P>
      <H>
        <Trans>What you get</Trans>
      </H>
      <Points>
        <li>
          <Trans>The same budget on your computer and your phone.</Trans>
        </li>
        <li>
          <Trans>
            <GuideLink to="bring-transactions">Bank linking</GuideLink>: new
            payments arrive by themselves.
          </Trans>
        </li>
        <li>
          <Trans>
            <GuideLink to="connect-ai">Your own AI</GuideLink> can look at your
            budget, if you want it to.
          </Trans>
        </li>
        <li>
          <Trans>
            Live prices for{' '}
            <GuideLink to="investments">shares and funds</GuideLink>.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>What it asks of you</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            One or two hours, once. You follow steps and copy commands. You do
            not need to have done this before, but you should not mind it.
          </Trans>
        </li>
        <li>
          <Trans>
            No money, if you stay within the free offer the steps use. That
            company does ask for a payment card, to check you are a real person.
          </Trans>
        </li>
        <li>
          <Trans>
            A little care: an update now and then, and a copy of your backups
            somewhere else.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>Do you need one?</Trans>
      </H>
      <P>
        <Trans>
          Not to budget. One device and{' '}
          <GuideLink to="import-file">files from your bank</GuideLink> are
          enough, with a <GuideLink to="backups">backup folder</GuideLink> to be
          safe. You can start that way and move your budget to a server later.
        </Trans>
      </P>
      <P>
        <OutLink to={OWN_SERVER_STEPS_URL}>
          <Trans>Open the full steps (in a new tab)</Trans>
        </OutLink>
      </P>
    </>
  );
}
