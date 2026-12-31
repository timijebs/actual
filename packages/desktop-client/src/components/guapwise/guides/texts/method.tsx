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

export function MoneyWithAPurpose() {
  return (
    <>
      <P>
        <Trans>
          <strong>The idea in one sentence:</strong> all the money you have
          right now gets a purpose, so none of it just disappears.
        </Trans>
      </P>
      <Example>
        <Trans>
          You have 1,000 in your bank today. Rent is 600, food about 250, and
          you would like 50 for fun. That is 900. The other 100 has no purpose
          yet, so Budget shows it as <strong>Unassigned</strong>.
        </Trans>
      </Example>
      <P>
        <Trans>
          Your aim is to bring Unassigned to <strong>0</strong>. Zero is not
          magic. It simply means you have decided about all your money. The last
          100 could go to savings, to car repairs, or to fun.
        </Trans>
      </P>
      <P>
        <Trans>
          Some people call this zero-based budgeting. It does not mean spending
          everything or having nothing left. Saving is a purpose too: Holiday
          and Emergency fund are categories like any other.
        </Trans>
      </P>
      <H>
        <Trans>How to do it</Trans>
      </H>
      <Steps>
        <li>
          <Trans>
            Look at the <strong>Unassigned</strong> card, on the right of
            Budget. A number there is money waiting for a purpose.
          </Trans>
        </li>
        <li>
          <Trans>
            Press <strong>Assign</strong>. A small pop-up opens with two ways:{' '}
            <strong>Quick fill</strong> and <strong>By hand</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>By hand:</strong> type an amount, choose the category, press
            Assign. Unassigned goes down. You can also click the amount in the{' '}
            <strong>Assigned</strong> column and type there.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Quick fill:</strong> GuapWise fills your categories from
            your targets or from what you did last month.
          </Trans>
        </li>
        <li>
          <Trans>
            Stop when the box says <strong>Everything is assigned</strong>.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>If you see this</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>Assigned too much:</strong> you handed out more than you
            have. Press <strong>Fix</strong> and take some back from a category.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Unassigned went up again:</strong> new money came in. Give
            it a purpose too.
          </Trans>
        </li>
      </Points>
      <OnPhone>
        <Trans>
          The Unassigned card at the top of Budget has the{' '}
          <strong>Quick fill</strong> button. To assign by hand, tap the amount
          beside a category. The arrows above the keypad go to the next one.
        </Trans>
      </OnPhone>
    </>
  );
}

export function OnlyRealMoney() {
  return (
    <>
      <P>
        <Trans>
          One rule makes this way of budgeting work: you can only plan with
          money that is <strong>in your accounts today</strong>.
        </Trans>
      </P>
      <P>
        <Trans>
          Not next week&apos;s pay. Not the bonus you expect. Only what is there
          now.
        </Trans>
      </P>
      <H>
        <Trans>Why</Trans>
      </H>
      <P>
        <Trans>
          If you plan with money you do not have yet, one late payment turns the
          whole plan into guesswork. A plan made with real money is always true.
        </Trans>
      </P>
      <H>
        <Trans>What if I am waiting for my pay?</Trans>
      </H>
      <P>
        <Trans>
          Use the money you have for what is due before pay day. When the pay
          arrives, it shows up as Unassigned and you plan the rest. Some
          categories sitting at zero until then is fine and honest.
        </Trans>
      </P>
      <H>
        <Trans>What if I want to look further ahead?</Trans>
      </H>
      <P>
        <Trans>
          Use <GuideLink to="forecast">Forecast</GuideLink>. It lets you plan
          with money you expect, on a trial copy, without touching your real
          budget.
        </Trans>
      </P>
    </>
  );
}

export function Categories() {
  return (
    <>
      <P>
        <Trans>
          A <strong>category</strong> is a purpose for money: Rent, Groceries,
          Holiday. Beginners often make 40 of them and give up. Aim for 10 to
          15. A new budget opens with these twelve:
        </Trans>
      </P>
      <Example>
        <Points>
          <li>
            <Trans>
              <strong>Bills:</strong> Rent, Utilities, Phone and internet,
              Insurance
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Everyday:</strong> Groceries, Transport, Eating out,
              Personal
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Later:</strong> Emergency fund, Holiday, Gifts, Car and
              repairs
            </Trans>
          </li>
        </Points>
      </Example>
      <H>
        <Trans>How to change them</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>Add:</strong> press + on a group&apos;s row for a category,
            or <strong>Category group</strong> above the list for a group.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Rename or hide:</strong> point at the category and press the
            pencil beside its name, or right-click it.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Merge two:</strong> press the pencil of the one you do not
            want and choose Delete. GuapWise asks which category gets its
            transactions and its money.
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          Your history stays, so nothing is final. After a month you will know
          which ones you really need.
        </Trans>
      </P>
      <H>
        <Trans>Two tips</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            Name a category after what the money is for, not where you spend it.
            Fun works better than Cinema and bars and games.
          </Trans>
        </li>
        <li>
          <Trans>
            Start the name with an emoji. The list becomes much quicker to read.
          </Trans>
        </li>
      </Points>
      <OnPhone>
        <Trans>
          Tap a category, then the three dots, to rename, hide or delete it. For
          a new one or another order, tap the month at the top of Budget and
          choose <strong>Edit categories</strong>.
        </Trans>
      </OnPhone>
    </>
  );
}

export function Overspending() {
  return (
    <>
      <P>
        <Trans>
          Sometimes you spend more than a category holds. Its{' '}
          <strong>Available</strong> amount then turns red. That is not a
          failure. It is the app telling you that the plan and real life
          disagree.
        </Trans>
      </P>
      <Example>
        <Trans>
          Groceries had 200. You spent 230. Groceries now shows -30 in red. The
          30 has already left your bank, so it has to come from another
          category, such as Fun or Gifts.
        </Trans>
      </Example>
      <H>
        <Trans>How to cover it</Trans>
      </H>
      <Steps>
        <li>
          <Trans>
            On Budget, click the <strong>red amount</strong> in the Available
            column.
          </Trans>
        </li>
        <li>
          <Trans>
            The amount to <strong>Cover</strong> is already filled in. Under{' '}
            <strong>From</strong>, choose the category that gives the money.
          </Trans>
        </li>
        <li>
          <Trans>
            Press <strong>OK</strong>. The red is gone, and the other category
            has that much less.
          </Trans>
        </li>
      </Steps>
      <H>
        <Trans>Why bother?</Trans>
      </H>
      <P>
        <Trans>
          Because it keeps the plan honest. I spent more on food, so I have less
          for fun: that is exactly the choice a budget is there to show you.
        </Trans>
      </P>
      <H>
        <Trans>What if I leave it red?</Trans>
      </H>
      <P>
        <Trans>
          When the month ends, GuapWise takes the overspending out of next
          month&apos;s Unassigned money, and the category starts again at zero.
          So you still pay for it, only without choosing how.
        </Trans>
      </P>
      <P>
        <Trans>
          Picked the wrong category? Press <strong>Undo</strong>. Moving money
          can always be reversed.
        </Trans>
      </P>
      <OnPhone>
        <Trans>
          Tap the red category, then <strong>Cover</strong>, and pick the
          category that gives the money.
        </Trans>
      </OnPhone>
    </>
  );
}

export function ChangingThePlan() {
  return (
    <>
      <P>
        <Trans>
          Your plan will not survive contact with real life, and it is not
          supposed to.
        </Trans>
      </P>
      <P>
        <Trans>
          A budget is not a promise you break. It is a plan you adjust. You
          moved money from Fun to Groceries. A friend&apos;s birthday came up. A
          bill was higher than expected. That is not failing. That is budgeting.
        </Trans>
      </P>
      <H>
        <Trans>What happens to money that is left?</Trans>
      </H>
      <P>
        <Trans>
          It stays in its category and is waiting there next month, as{' '}
          <strong>Carried over</strong>. A Holiday category that gets 50 a month
          simply keeps growing.
        </Trans>
      </P>
      <H>
        <Trans>Every new month, three steps</Trans>
      </H>
      <Steps>
        <li>
          <Trans>
            Cover anything that is still red in the month that is ending.
          </Trans>
        </li>
        <li>
          <Trans>
            Go to the new month and assign your money until Unassigned is 0.
          </Trans>
        </li>
        <li>
          <Trans>
            Change the amounts that did not fit. If food was 330 three times, it
            is not 250.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          That last step is the whole skill. After about three months your
          numbers are real, not guesses.
        </Trans>
      </P>
    </>
  );
}

export function BufferDays() {
  return (
    <>
      <P>
        <Trans>
          Buffer days measure how long your money waits, on average, between
          coming in and going out.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>A low number</strong>, say 3 days, means you spend money
            almost as soon as it arrives.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Around 30 days</strong> means this month is paid for by last
            month&apos;s income. That is a calm place to be.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>Why it matters</Trans>
      </H>
      <P>
        <Trans>
          Money stress is often less about how much you earn and more about
          being a few days from empty. This number shows whether you are moving
          away from that.
        </Trans>
      </P>
      <H>
        <Trans>Where to see it</Trans>
      </H>
      <P>
        <Trans>
          Open <strong>Insights</strong>, then the <strong>Buffer days</strong>{' '}
          tab. It needs a few weeks of transactions before it means anything.
        </Trans>
      </P>
      <H>
        <Trans>How to raise it</Trans>
      </H>
      <P>
        <Trans>
          Leave a little unspent at the end of each month, so the next month
          starts with money already in place. Even a few days more is a real
          improvement. There is no score to reach. Watch the direction.
        </Trans>
      </P>
    </>
  );
}

export function MoneyForLater() {
  return (
    <>
      <P>
        <Trans>
          The costs people forget are the ones that come rarely: yearly
          insurance, gifts in December, a car service, a new phone.
        </Trans>
      </P>
      <P>
        <Trans>
          The trick is simple:{' '}
          <strong>
            divide the cost by the number of months until it is due.
          </strong>
        </Trans>
      </P>
      <Example>
        <Trans>
          A bill of 360 in 12 months needs 30 a month. A trip of 600 in 6 months
          needs 100 a month.
        </Trans>
      </Example>
      <H>
        <Trans>Let GuapWise do the sum</Trans>
      </H>
      <Steps>
        <li>
          <Trans>Make a category with the name of the cost.</Trans>
        </li>
        <li>
          <Trans>
            Click its row on Budget (not on the name), then{' '}
            <strong>Create target</strong> in the panel on the right.
          </Trans>
        </li>
        <li>
          <Trans>
            Choose <strong>Yearly</strong> for something that comes back every
            year, or <strong>Custom</strong> for a one-off with a date. Fill in
            the amount and the date, then <strong>Save target</strong>.
          </Trans>
        </li>
        <li>
          <Trans>
            Each month the category shows how much it needs.{' '}
            <strong>Assign</strong>, <strong>Quick fill</strong>,{' '}
            <strong>Fund targets</strong> fills it.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          The bill still arrives. Nothing happens to your month, because you
          already paid for it in small pieces.
        </Trans>
      </P>
      <P>
        <Trans>
          More about targets: <GuideLink to="targets">Targets</GuideLink>. Tight
          month? <GuideLink to="pause-target">Pause one</GuideLink>.
        </Trans>
      </P>
    </>
  );
}
