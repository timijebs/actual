import { Trans } from 'react-i18next';

import {
  Example,
  GuideLink,
  H,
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
          A <strong>target</strong> tells GuapWise how much a category should
          get, so it can tell you what is still missing. It never moves money by
          itself.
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
            Press <strong>Create target</strong> and choose how often:{' '}
            <strong>Weekly</strong>, <strong>Monthly</strong>,{' '}
            <strong>Yearly</strong> or <strong>Custom</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Fill in the amount you need and when it is due, then{' '}
            <strong>Save target</strong>.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          If the category is short, it shows how much it needs. The{' '}
          <strong>Needs money</strong> filter lists all of them, and{' '}
          <strong>Assign</strong>, <strong>Quick fill</strong>,{' '}
          <strong>Fund targets</strong> fills them in one go.
        </Trans>
      </P>
      <H>
        <Trans>When a new month starts</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>Add the full amount again:</strong> for bills and for saving
            that should keep growing.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Top it back up to the amount:</strong> for everyday
            spending. What is left over counts, so you only add the difference.
          </Trans>
        </li>
      </Points>
      <Example>
        <Trans>
          Groceries has a monthly target of 300 that tops up. At the end of the
          month 40 is left. Next month GuapWise asks for 260.
        </Trans>
      </Example>
      <P>
        <Trans>
          <strong>Custom</strong> covers the rest: every few weeks, by a certain
          date, or building up an amount and keeping it, such as an emergency
          fund.
        </Trans>
      </P>
      <OnPhone>
        <Trans>
          Tap the category on Budget. The target is in the sheet that opens.
        </Trans>
      </OnPhone>
    </>
  );
}

export function PauseTarget() {
  return (
    <>
      <P>
        <Trans>
          Some months are tight. You can tell GuapWise not to ask for a category
          this month, without deleting its target.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>Click the category&apos;s row on Budget.</Trans>
        </li>
        <li>
          <Trans>
            In the target card on the right, switch on{' '}
            <strong>Pause this target for this month</strong>.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          GuapWise stops counting it as needing money. Next month it asks again.
          Changed your mind? Switch it off in the same place.
        </Trans>
      </P>
      <P>
        <Trans>
          Pausing is not failing. Choosing what can wait is exactly what a plan
          is for.
        </Trans>
      </P>
    </>
  );
}

export function MovingMoney() {
  return (
    <>
      <P>
        <Trans>
          Plans change, and money can always move from one category to another.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            On Budget, click the amount in the <strong>Available</strong>{' '}
            column.
          </Trans>
        </li>
        <li>
          <Trans>
            If it is green, choose how much to <strong>Move</strong> and where{' '}
            <strong>To</strong>. If it is red, choose where to{' '}
            <strong>Cover</strong> it <strong>From</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Press <strong>OK</strong>.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          You can also move money back to <strong>Unassigned</strong>, at the
          top of the list.
        </Trans>
      </P>
      <H>
        <Trans>See what you moved</Trans>
      </H>
      <P>
        <Trans>
          <strong>Money moves</strong>, above the right-hand panel, lists every
          move with its date. <strong>Undo</strong> and <strong>Redo</strong>{' '}
          sit next to it and take you back to the screen where the change
          happened.
        </Trans>
      </P>
      <OnPhone>
        <Trans>
          Tap the category, then <strong>Move</strong>. Type how much and pick
          where it goes.
        </Trans>
      </OnPhone>
    </>
  );
}

export function Transfers() {
  return (
    <>
      <P>
        <Trans>
          Moving money from your current account to your savings is not spending
          and not income. It is a <strong>transfer</strong>: the same money in
          another place.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>Add a transaction in the account the money leaves.</Trans>
        </li>
        <li>
          <Trans>
            As payee, choose the other account from the{' '}
            <strong>Transfer To/From</strong> list.
          </Trans>
        </li>
        <li>
          <Trans>Fill in the amount and save.</Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          GuapWise writes both sides for you, and your categories do not change.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Both sides came from your bank?</strong> GuapWise pairs them
            when it is sure. If it did not, select the two transactions, press{' '}
            <strong>More</strong> and choose <strong>Make transfer</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Paying a loan, or buying investments?</strong> That money
            leaves your budget, so this kind of transfer does get a category.
          </Trans>
        </li>
      </Points>
    </>
  );
}

export function Splitting() {
  return (
    <>
      <P>
        <Trans>
          One payment, several purposes: a supermarket trip with groceries and a
          birthday gift.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Click the transaction&apos;s <strong>Category</strong> and choose{' '}
            <strong>Split Transaction</strong> at the bottom of the list.
          </Trans>
        </li>
        <li>
          <Trans>
            Give each part its own category and amount. GuapWise shows what is
            left to divide.
          </Trans>
        </li>
        <li>
          <Trans>Save when nothing is left.</Trans>
        </li>
      </Steps>
      <H>
        <Trans>You paid for someone else</Trans>
      </H>
      <P>
        <Trans>
          Dinner for four on your card? Select the transaction, press{' '}
          <strong>More</strong> and choose{' '}
          <strong>Split off what others owe</strong>. Your category only counts
          your own share, and the rest waits until they pay you back.
        </Trans>
      </P>
    </>
  );
}

export function PayInN() {
  return (
    <>
      <P>
        <Trans>
          Paying in 3 or 4 is easy to lose track of: you owe the full price, but
          only a part leaves your bank each time.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            When the first payment shows up in your account, select it and press{' '}
            <strong>Pay in N</strong> in the bar at the bottom.
          </Trans>
        </li>
        <li>
          <Trans>
            Fill in the shop, the full price, the number of instalments and how
            often you pay.
          </Trans>
        </li>
        <li>
          <Trans>
            Choose the category the payments come out of, then{' '}
            <strong>Create plan</strong>.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          GuapWise keeps what you still owe in a <strong>Pay later</strong>{' '}
          account and puts every coming payment on the calendar. Your budget
          only counts each payment when it is made.
        </Trans>
      </P>
      <P>
        <Trans>
          Paying early? Open the Pay later account and its{' '}
          <strong>Plans</strong>, then <strong>Pay next now</strong> or{' '}
          <strong>Pay off the rest</strong>.
        </Trans>
      </P>
    </>
  );
}

export function RefundsGuide() {
  return (
    <>
      <P>
        <Trans>
          Sent something back? Let GuapWise remember that money is coming.
        </Trans>
      </P>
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
            . It now shows on Budget under <strong>Refunds on the way</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            When the money arrives, GuapWise points it out. Press{' '}
            <strong>Link</strong> to confirm.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          The money goes back into the category the purchase came from, so your
          plan is repaired. Do not count on it before it is there: until then it
          adds nothing to your budget.
        </Trans>
      </P>
    </>
  );
}

export function Loans() {
  return (
    <>
      <P>
        <Trans>
          Add a loan as an account with a loan type, such as Mortgage, Car loan
          or Personal loan. What you owe counts in your net worth, not in your
          budget.
        </Trans>
      </P>
      <P>
        <Trans>Open the account and you find three cards:</Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Loan details:</strong> press Edit for the interest rate, the
            monthly payment and when repayments start.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Paying it off:</strong> when you will be done, and what a
            little extra each month would change.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Savings for this loan:</strong> link the category you save
            in, and see how much of the loan it would already cover.
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          The monthly payment itself is a{' '}
          <GuideLink to="transfers">transfer</GuideLink> to the loan account,
          with a category such as Loan payment.
        </Trans>
      </P>
    </>
  );
}

export function Currencies() {
  return (
    <>
      <P>
        <Trans>
          A loan or tracking account can be in another currency than your
          budget: savings in naira, shares in dollars.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            First choose your budget&apos;s own currency in{' '}
            <strong>Settings</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Open the account and press <strong>Currency</strong> beside its
            balance.
          </Trans>
        </li>
        <li>
          <Trans>
            Choose what the account holds, and whether to use the daily rates or
            a rate you type yourself.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          The account shows its own currency. Totals and net worth are turned
          into yours. Accounts you budget from always stay in your budget&apos;s
          currency.
        </Trans>
      </P>
    </>
  );
}

export function Investments() {
  return (
    <>
      <P>
        <Trans>
          Add investments as an account of the type Asset. Then you can let
          GuapWise follow their value.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Open the account and press <strong>Holdings</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Press <strong>Add a holding</strong>, search by name or ticker, and
            type how many you own.
          </Trans>
        </li>
        <li>
          <Trans>Fill in the cash left in the account, if there is any.</Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          GuapWise looks up the prices and records the difference as one{' '}
          <strong>Market change</strong> a day. Live prices for shares and funds
          need your <GuideLink to="own-server">own GuapWise server</GuideLink>.
          Without it, type the price yourself.
        </Trans>
      </P>
      <P>
        <Trans>
          A rise in value is not money you can spend, so it never adds to
          Unassigned.
        </Trans>
      </P>
      <P>
        <Trans>
          Prices come from Yahoo, which needs no key and suits a server that is
          only yours. If you share GuapWise or prefer an official source, press{' '}
          <strong>Prices from Yahoo</strong> at the bottom of Holdings and paste
          your own free Twelve Data key. That one covers US shares, funds and
          crypto, not European exchanges, and allows 8 prices a minute.
        </Trans>
      </P>
    </>
  );
}

export function Forecast() {
  return (
    <>
      <P>
        <Trans>
          What if I get a raise? Can I afford that trip in May? Forecast lets
          you try it out on a copy of your budget.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Switch on <strong>Forecast</strong> at the top of Budget. The
            colours change, so you always know you are only trying.
          </Trans>
        </li>
        <li>
          <Trans>
            Add the money you expect under <strong>Expected money</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Plan the coming months as usual. Your real budget does not change.
          </Trans>
        </li>
        <li>
          <Trans>
            Switch it off when you are done. GuapWise asks whether to keep the
            forecast for another time or throw it away.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>Outlook and the bills calendar</Trans>
      </H>
      <P>
        <Trans>
          The <strong>Outlook</strong> tab in Insights shows where your balance
          is heading, from your scheduled bills and pay. The calendar below it
          puts every bill on its day, with your balance that evening, and warns
          you when an account would run short.
        </Trans>
      </P>
      <P>
        <Trans>
          It only knows what you tell it, so add your{' '}
          <GuideLink to="scheduled-bills">scheduled bills</GuideLink> first. A
          bill that is late counts today, until it is paid.
        </Trans>
      </P>
    </>
  );
}

export function InsightsGuide() {
  return (
    <>
      <P>
        <Trans>
          Insights answers one question per tab. The buttons at the top choose
          the period, the categories and the accounts.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Where it went:</strong> which categories took most of your
            money?
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Spending over time:</strong> is a cost going up or down?
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Net worth:</strong> everything you own minus everything you
            owe.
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
            <strong>Buffer days:</strong> how far ahead does your money reach? (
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
          Look for one thing that surprises you, not at every number. That one
          thing is what you change next month.
        </Trans>
      </P>
    </>
  );
}

export function PrivacyPhone() {
  return (
    <>
      <H>
        <Trans>Hide the amounts</Trans>
      </H>
      <P>
        <Trans>
          The eye at the top right hides every amount, for when someone can see
          your screen. Click it again to bring them back. On a phone, tap{' '}
          <strong>More</strong> and switch on <strong>Hide amounts</strong>.
        </Trans>
      </P>
      <H>
        <Trans>GuapWise on your phone</Trans>
      </H>
      <P>
        <Trans>
          Open the same address on your phone and add it to your home screen, so
          it opens like an app. <strong>Settings</strong>,{' '}
          <strong>Install GuapWise</strong> has the steps for your phone.
        </Trans>
      </P>
      <P>
        <Trans>
          To see the same budget on two devices you need your{' '}
          <GuideLink to="own-server">own GuapWise server</GuideLink>. Without
          one, each device keeps its own.
        </Trans>
      </P>
      <H>
        <Trans>Quick add</Trans>
      </H>
      <P>
        <Trans>
          The gold <strong>+</strong> in the middle of the phone&apos;s bottom
          bar adds a payment in a few seconds, while you are still at the till:
          the amount, who you paid, done. On a computer it is{' '}
          <strong>Add a payment</strong> in the sidebar, or the{' '}
          <strong>Q</strong> key. GuapWise suggests the category you used last
          time and says what that category has left. Money coming in and moves
          between your accounts are there too.
        </Trans>
      </P>
      <H>
        <Trans>Lost a phone or a laptop?</Trans>
      </H>
      <P>
        <Trans>
          With your own server, open <strong>Settings</strong>,{' '}
          <strong>General</strong> on another device and find{' '}
          <strong>Signed-in devices</strong>. Sign the lost one out there, and
          it stops getting anything new. What was already on it stays on it, so
          a lock on the phone itself still matters.
        </Trans>
      </P>
      <P>
        <Trans>
          Could someone know your server password? Then change it: on a
          computer, click the cloud at the top right and choose{' '}
          <strong>Change password</strong>. That signs out every device and
          every connected AI at once.
        </Trans>
      </P>
    </>
  );
}

export function BankLinkEnds() {
  return (
    <>
      <P>
        <Trans>
          Banks only let GuapWise read your payments for a limited time. After
          that you have to say yes again. That is a safety rule of your bank,
          not a fault.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            A banner on Budget warns you some days ahead. Press{' '}
            <strong>Reconnect</strong>.
          </Trans>
        </li>
        <li>
          <Trans>Approve on your bank&apos;s own page.</Trans>
        </li>
        <li>
          <Trans>Done. GuapWise carries on where it stopped.</Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          Not now? Only the syncing stops. Everything you already have stays,
          and once you reconnect GuapWise fetches what you missed, as far back
          as your bank allows.
        </Trans>
      </P>
      <P>
        <Trans>
          Want to end it yourself? Open the account&apos;s menu and choose{' '}
          <strong>Unlink account</strong>. Once no account uses that bank any
          more, your permission there ends too.
        </Trans>
      </P>
    </>
  );
}
