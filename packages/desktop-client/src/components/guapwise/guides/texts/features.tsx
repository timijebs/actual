import { Trans } from 'react-i18next';

import {
  Example,
  GuideLink,
  More,
  OnComputer,
  OnPhone,
  P,
  Points,
  Steps,
} from '#components/guapwise/guides/GuideText';

export function Targets() {
  return (
    <>
      <P>
        <Trans>
          A <strong>target</strong> says how much a category should get.
          GuapWise then shows what is still missing. It never moves money by
          itself.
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
              Press <strong>Create target</strong> and choose{' '}
              <strong>Weekly</strong>, <strong>Monthly</strong>,{' '}
              <strong>Yearly</strong> or <strong>Custom</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Type the amount and when it is due, then{' '}
              <strong>Save target</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              On Budget, tap the category, then <strong>Set a target</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Choose <strong>Weekly</strong>, <strong>Monthly</strong>,{' '}
              <strong>Yearly</strong> or <strong>Custom</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Type the amount and when it is due, then{' '}
              <strong>Save target</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>
          The <strong>Needs money</strong> filter lists what is short. Quick
          fill, <strong>Fund targets</strong> fills it all in one go.
        </Trans>
      </P>
      <More title={<Trans>What does a new month do?</Trans>}>
        <Points>
          <li>
            <Trans>
              <strong>Add the full amount again:</strong> for bills and savings
              that should keep growing.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Top it back up to the amount:</strong> for everyday
              spending. What is left counts.
            </Trans>
          </li>
        </Points>
        <Example>
          <Trans>
            Groceries tops up to 300 and 40 is left. Next month GuapWise asks
            for 260.
          </Trans>
        </Example>
      </More>
      <More title={<Trans>When do I use Custom?</Trans>}>
        <P>
          <Trans>
            Every few weeks, by a certain date, or to build up an amount and
            keep it, such as an emergency fund.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function PauseTarget() {
  return (
    <>
      <P>
        <Trans>Tight month? Let a target rest, without deleting it.</Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>Click the category&apos;s row on Budget.</Trans>
          </li>
          <li>
            <Trans>
              On the target, switch on{' '}
              <strong>Pause this target for this month</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Tap the category on Budget, then <strong>Target</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Switch on <strong>Pause this target for this month</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>
          Next month it asks again. Changed your mind? Switch it off in the same
          place.
        </Trans>
      </P>
      <More title={<Trans>Is pausing cheating?</Trans>}>
        <P>
          <Trans>
            No. Choosing what can wait is exactly what a plan is for.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function MovingMoney() {
  return (
    <>
      <P>
        <Trans>
          Plans change. Money can always move from one category to another.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              On Budget, click the amount under <strong>Available</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Choose how much, and where <strong>To</strong>. If it is red,
              choose where to cover it <strong>From</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Press <strong>OK</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              On Budget, tap the category, then <strong>Move</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Tap where the money goes. The amount can be changed first.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>
          You can also move it back to <strong>Unassigned</strong>.
        </Trans>
      </P>
      <More title={<Trans>Where do I see what I moved?</Trans>}>
        <OnComputer>
          <P>
            <Trans>
              <strong>Money trail</strong>, above the right-hand panel, lists
              every move. <strong>Undo</strong> and <strong>Redo</strong> are
              beside it.
            </Trans>
          </P>
        </OnComputer>
        <OnPhone>
          <P>
            <Trans>
              Tap the month at the top of Budget, then{' '}
              <strong>Money trail</strong>.
            </Trans>
          </P>
        </OnPhone>
      </More>
    </>
  );
}

export function Transfers() {
  return (
    <>
      <P>
        <Trans>
          Money going from your current account to your savings is not spending.
          It is a <strong>transfer</strong>: the same money in another place.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>Add a transaction in the account the money leaves.</Trans>
          </li>
          <li>
            <Trans>
              As payee, choose the other account under{' '}
              <strong>Transfer To/From</strong>.
            </Trans>
          </li>
          <li>
            <Trans>Type the amount and save.</Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Tap the gold + and choose <strong>Transfer</strong>.
            </Trans>
          </li>
          <li>
            <Trans>Type the amount, and pick from and to.</Trans>
          </li>
          <li>
            <Trans>
              Tap <strong>Save</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>
          GuapWise writes both sides. Your categories do not change.
        </Trans>
      </P>
      <More title={<Trans>Both sides came from my bank</Trans>}>
        <P>
          <Trans>
            GuapWise pairs them when it is sure. If it did not, select the two
            payments and choose <strong>Make transfer</strong> in the menu.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Paying a loan, or buying investments</Trans>}>
        <P>
          <Trans>
            That money leaves your budget, so this kind of transfer does get a
            category.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Splitting() {
  return (
    <>
      <P>
        <Trans>
          One payment, several purposes: groceries and a gift on one receipt.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              Click the payment&apos;s <strong>Category</strong>, then{' '}
              <strong>Split Transaction</strong> at the bottom of the list.
            </Trans>
          </li>
          <li>
            <Trans>Give each part a category and an amount.</Trans>
          </li>
          <li>
            <Trans>Save when nothing is left.</Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Open the payment and tap <strong>Split</strong>. For a new one,
              tap + and then <strong>Split or more</strong>.
            </Trans>
          </li>
          <li>
            <Trans>Give each part a category and an amount.</Trans>
          </li>
          <li>
            <Trans>Save when nothing is left.</Trans>
          </li>
        </Steps>
      </OnPhone>
      <More title={<Trans>I paid for someone else too</Trans>}>
        <P>
          <Trans>
            On a computer, select the payment, press <strong>More</strong> and
            choose <strong>Split off what others owe</strong>. Your category
            only counts your share. The rest waits until they pay you back.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function PayInN() {
  return (
    <>
      <P>
        <Trans>
          Paid in 3 or 4? GuapWise keeps track of what you still owe.
        </Trans>
      </P>
      <OnPhone>
        <P>
          <Trans>Set it up on a computer:</Trans>
        </P>
      </OnPhone>
      <Steps>
        <li>
          <Trans>
            Select the first payment in your account and press{' '}
            <strong>Pay in N</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Fill in the shop, the full price, how many payments and how often.
          </Trans>
        </li>
        <li>
          <Trans>
            Choose the category, then <strong>Create plan</strong>.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          Every coming payment lands on the calendar. Your budget counts each
          one when it is paid.
        </Trans>
      </P>
      <More title={<Trans>Where is what I still owe?</Trans>}>
        <P>
          <Trans>
            In a <strong>Pay later</strong> account.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I want to pay early</Trans>}>
        <P>
          <Trans>
            Open the Pay later account and its <strong>Plans</strong>, then{' '}
            <strong>Pay next now</strong> or <strong>Pay off the rest</strong>.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function RefundsGuide() {
  return (
    <>
      <P>
        <Trans>
          Sent something back? GuapWise remembers that money is coming.
        </Trans>
      </P>
      <OnPhone>
        <P>
          <Trans>Set it up on a computer:</Trans>
        </P>
      </OnPhone>
      <Steps>
        <li>
          <Trans>
            Select the purchase in its account and press <strong>Refund</strong>
            .
          </Trans>
        </li>
        <li>
          <Trans>
            Type what you expect back and press <strong>Mark refund due</strong>
            .
          </Trans>
        </li>
        <li>
          <Trans>
            When the money arrives, press <strong>Link</strong> to confirm.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>It goes back into the category the purchase came from.</Trans>
      </P>
      <More title={<Trans>Can I spend it already?</Trans>}>
        <P>
          <Trans>
            No. Until it arrives, it adds nothing to your budget. Budget lists
            it under <strong>Refunds on the way</strong>.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Loans() {
  return (
    <>
      <P>
        <Trans>
          Add a loan as an account with a loan type, such as Mortgage or Car
          loan. What you owe counts in your net worth, not in your budget.
        </Trans>
      </P>
      <OnComputer>
        <P>
          <Trans>Open the account to see:</Trans>
        </P>
      </OnComputer>
      <OnPhone>
        <P>
          <Trans>
            Open the account and tap <strong>Loan plan</strong> to see:
          </Trans>
        </P>
      </OnPhone>
      <Points>
        <li>
          <Trans>
            <strong>Loan details:</strong> interest, monthly payment, when it
            starts.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Paying it off:</strong> when you are done, and what a little
            extra would change.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Savings for this loan:</strong> how much a savings category
            would already cover.
          </Trans>
        </li>
      </Points>
      <More title={<Trans>How do I enter the monthly payment?</Trans>}>
        <P>
          <Trans>
            As a <GuideLink to="transfers">transfer</GuideLink> to the loan
            account, with a category such as Loan payment.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Currencies() {
  return (
    <>
      <P>
        <Trans>
          Naira here, euros there: every account can hold its own currency, in
          one budget.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              New account: choose its <strong>Currency</strong> when you add it.
            </Trans>
          </li>
          <li>
            <Trans>
              One you already have: right-click it in the sidebar and choose{' '}
              <strong>Currency</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              New account: choose its <strong>Currency</strong> when you add it.
            </Trans>
          </li>
          <li>
            <Trans>
              One you already have: open it, tap its name and choose{' '}
              <strong>Currency</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <P>
        <Trans>
          You type what you paid. Your budget counts it in its own currency, at
          that day&apos;s rate.
        </Trans>
      </P>
      <More title={<Trans>Why did Unassigned change by itself?</Trans>}>
        <P>
          <Trans>
            Rates move after money arrived. Every Monday GuapWise counts the
            difference and puts it in Unassigned, as{' '}
            <strong>Exchange rates</strong>. What your categories have never
            changes by itself.
          </Trans>
        </P>
      </More>
      <More title={<Trans>How do I move money to another currency?</Trans>}>
        <P>
          <Trans>
            Add a <strong>Transfer</strong>, type what left, and under Arrived
            what your bank says came in. What the exchange cost you shows in
            Exchange rates.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Where do the rates come from?</Trans>}>
        <P>
          <Trans>
            From Frankfurter, every day, free. Under Currency you can also type
            your own rate: it counts from that day on.
          </Trans>
        </P>
      </More>
      <More title={<Trans>What does not work there yet?</Trans>}>
        <P>
          <Trans>
            Pay in N and refunds need an account in your budget&apos;s own
            currency. Targets are always in that currency too.
          </Trans>
        </P>
      </More>
      <More title={<Trans>How do I choose my budget&apos;s currency?</Trans>}>
        <P>
          <Trans>
            In <strong>Settings</strong>, <strong>General</strong>. Choose the
            one you live in.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Investments() {
  return (
    <>
      <P>
        <Trans>
          Say what you own, and the account follows its price: shares, funds and
          coins, in any currency, with the rise or fall of the day.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Add an account of the type <strong>Asset</strong>, open it and press{' '}
            <strong>Holdings</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Press <strong>Add a holding</strong>, search for it, and type how
            many you own.
          </Trans>
        </li>
        <li>
          <Trans>Fill in the cash left in the account, if any.</Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          A rise in value is not money you can spend, so it never adds to
          Unassigned.
        </Trans>
      </P>
      <More title={<Trans>Do prices update by themselves?</Trans>}>
        <P>
          <Trans>
            With <GuideLink to="own-server">your own server</GuideLink>, yes:
            when you open GuapWise and every 15 minutes while it is open. Each
            day gets one <strong>Market change</strong> in the account. Without
            a server, type the price yourself.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Where do prices come from?</Trans>}>
        <P>
          <Trans>
            From Yahoo, which needs no key and suits a server that is only
            yours. For an official source, use the line about prices at the
            bottom of Holdings and paste a free Twelve Data key. It covers US
            shares, funds and crypto, not European exchanges.
          </Trans>
        </P>
        <P>
          <Trans>
            Not listed there, such as Nigerian shares? Type the price, and
            change it when you like.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Forecast() {
  return (
    <>
      <P>
        <Trans>
          What if I get a raise? Can I afford that trip in May? Try it on a{' '}
          <strong>copy</strong> of your budget.
        </Trans>
      </P>
      <OnPhone>
        <P>
          <Trans>You switch it on from a computer:</Trans>
        </P>
      </OnPhone>
      <Steps>
        <li>
          <Trans>
            Switch on <strong>Forecast</strong> at the top of Budget. The
            colours change.
          </Trans>
        </li>
        <li>
          <Trans>
            Add what you expect under <strong>Expected money</strong>.
          </Trans>
        </li>
        <li>
          <Trans>Plan the coming months as usual, then switch it off.</Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          Your real budget does not change. GuapWise asks whether to keep the
          forecast.
        </Trans>
      </P>
      <More title={<Trans>What is Outlook?</Trans>}>
        <P>
          <Trans>
            A tab in Insights. It shows where your balance is heading, with a
            calendar of your bills, and warns you when an account would run
            short.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Why is Outlook empty?</Trans>}>
        <P>
          <Trans>
            It only knows what you tell it. Add your{' '}
            <GuideLink to="scheduled-bills">bills and pay</GuideLink> first. A
            late bill counts today, until it is paid.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function InsightsGuide() {
  return (
    <>
      <P>
        <Trans>Each tab answers one question.</Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Where it went:</strong> which categories took the most?
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Spending over time:</strong> is a cost going up or down?
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Net worth:</strong> what you own, minus what you owe.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Money in and out:</strong> did you live on less than you
            earned?
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Buffer days:</strong> how long does your money last? (
            <GuideLink to="buffer-days">more</GuideLink>)
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Outlook:</strong> what is coming? (
            <GuideLink to="forecast">more</GuideLink>)
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          <strong>Tip:</strong> look for one surprise. That is what you change
          next month.
        </Trans>
      </P>
      <OnComputer>
        <More
          title={<Trans>Can I look at one category, or another period?</Trans>}
        >
          <P>
            <Trans>
              Yes, with the buttons at the top: period, categories and accounts.
            </Trans>
          </P>
        </More>
      </OnComputer>
      <OnPhone>
        <More
          title={<Trans>Can I look at one category, or another period?</Trans>}
        >
          <P>
            <Trans>
              Yes, with the filter button at the top: period, categories and
              accounts.
            </Trans>
          </P>
        </More>
      </OnPhone>
    </>
  );
}

export function PrivacyPhone() {
  return (
    <>
      <OnComputer>
        <P>
          <Trans>
            <strong>Hide the amounts:</strong> click the eye at the top right.
            Click again to show them.
          </Trans>
        </P>
      </OnComputer>
      <OnPhone>
        <P>
          <Trans>
            <strong>Hide the amounts:</strong> tap <strong>More</strong> and
            switch on <strong>Hide amounts</strong>.
          </Trans>
        </P>
      </OnPhone>
      <OnComputer>
        <P>
          <Trans>
            <strong>Add a payment fast:</strong> press{' '}
            <strong>Add a payment</strong> in the sidebar, or the{' '}
            <strong>Q</strong> key.
          </Trans>
        </P>
      </OnComputer>
      <OnPhone>
        <P>
          <Trans>
            <strong>Add a payment fast:</strong> tap the gold +, while you are
            still at the till.
          </Trans>
        </P>
      </OnPhone>
      <OnComputer>
        <P>
          <Trans>
            <strong>On your phone:</strong> open this address there, then{' '}
            <strong>More</strong>, <strong>Settings</strong>,{' '}
            <strong>Install GuapWise</strong>.
          </Trans>
        </P>
      </OnComputer>
      <OnPhone>
        <P>
          <Trans>
            <strong>Like an app:</strong> <strong>More</strong>,{' '}
            <strong>Settings</strong>, <strong>Install GuapWise</strong> shows
            what to tap.
          </Trans>
        </P>
      </OnPhone>
      <P>
        <GuideLink to="laptop-and-phone">
          <Trans>The same budget on two devices?</Trans>
        </GuideLink>
      </P>
      <More title={<Trans>I lost a phone or a laptop</Trans>}>
        <P>
          <Trans>
            If it was signed in: on another device, open{' '}
            <strong>Settings</strong>, <strong>General</strong>,{' '}
            <strong>Signed-in devices</strong> and sign the lost one out. What
            was already on it stays on it, so a screen lock matters too.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Someone may know my server password</Trans>}>
        <P>
          <Trans>
            On a computer, click the cloud at the top right and choose{' '}
            <strong>Change password</strong>. That signs out every device and
            every connected AI.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function BankLinkEnds() {
  return (
    <>
      <P>
        <Trans>
          Your bank lets GuapWise read your payments for a limited time. Then
          you say yes again. That is normal.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Budget warns you some days ahead. Press <strong>Reconnect</strong>.
          </Trans>
        </li>
        <li>
          <Trans>Approve on your bank&apos;s own page.</Trans>
        </li>
        <li>
          <Trans>Done. GuapWise carries on where it stopped.</Trans>
        </li>
      </Steps>
      <More title={<Trans>What if I wait?</Trans>}>
        <P>
          <Trans>
            Only the syncing stops. When you reconnect, GuapWise fetches what
            you missed, as far back as your bank allows.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I want to end it myself</Trans>}>
        <P>
          <Trans>
            On a computer, open the account&apos;s menu and choose{' '}
            <strong>Unlink account</strong>. Once no account uses that bank,
            your permission there ends too.
          </Trans>
        </P>
      </More>
    </>
  );
}
