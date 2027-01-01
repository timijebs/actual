import { Trans } from 'react-i18next';

import {
  Example,
  GuideLink,
  InNigeria,
  More,
  OnComputer,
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
          Give all the money you have now a purpose. <strong>Unassigned</strong>{' '}
          is what still has none. Aim for <strong>0</strong>.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              On Budget, press <strong>Assign</strong> on the Unassigned card.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Quick fill</strong> fills many categories at once.{' '}
              <strong>By hand</strong> does one at a time.
            </Trans>
          </li>
          <li>
            <Trans>
              Stop when it says <strong>Everything is assigned</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              On Budget, tap <strong>Quick fill</strong> to fill many categories
              at once.
            </Trans>
          </li>
          <li>
            <Trans>
              Or tap the amount beside a category and type what it gets.
            </Trans>
          </li>
          <li>
            <Trans>
              Stop when Unassigned is <strong>0</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <Example>
        <Trans>
          You have 1,000. Rent is 600, food 250, fun 50. The last 100 is
          Unassigned until you decide: savings, perhaps?
        </Trans>
      </Example>
      <More title={<Trans>Does zero mean I have nothing left?</Trans>}>
        <P>
          <Trans>
            No. It means you have decided about all of it. Saving is a purpose
            too.
          </Trans>
        </P>
      </More>
      <More title={<Trans>It says Assigned too much</Trans>}>
        <P>
          <Trans>
            You gave out more than you have. Press the button on the card,{' '}
            <strong>Fix</strong> or <strong>Fix it</strong>, and take some back
            from a category.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Unassigned went up again</Trans>}>
        <P>
          <Trans>New money came in. Give it a purpose too.</Trans>
        </P>
      </More>
    </>
  );
}

export function OnlyRealMoney() {
  return (
    <>
      <P>
        <Trans>
          Only plan with money that is <strong>in your accounts today</strong>.
          Not next week&apos;s pay, not the bonus you expect.
        </Trans>
      </P>
      <P>
        <Trans>
          A plan made with real money is always true. One late payment cannot
          break it.
        </Trans>
      </P>
      <More title={<Trans>I am waiting for my pay</Trans>}>
        <P>
          <Trans>
            Use what you have for what is due before pay day. When the pay
            arrives, it shows up as Unassigned and you plan the rest. Until then
            some categories stay at zero, and that is fine.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I want to look further ahead</Trans>}>
        <P>
          <Trans>
            Use <GuideLink to="forecast">Forecast</GuideLink>. It plans with
            money you expect, on a trial copy.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Categories() {
  return (
    <>
      <P>
        <Trans>
          A <strong>category</strong> is a purpose for money. Aim for 10 to 15,
          not 40. You start with twelve.
        </Trans>
      </P>
      <OnComputer>
        <Points>
          <li>
            <Trans>
              <strong>Add:</strong> press + on a group&apos;s row, or{' '}
              <strong>Category group</strong> above the list.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Rename, hide or delete:</strong> point at the name and
              press its pencil.
            </Trans>
          </li>
        </Points>
      </OnComputer>
      <OnPhone>
        <Points>
          <li>
            <Trans>
              <strong>Rename, hide or delete:</strong> tap the category, then
              the three dots.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Add, or change the order:</strong> tap the month at the
              top of Budget, then <strong>Edit categories</strong>.
            </Trans>
          </li>
        </Points>
      </OnPhone>
      <P>
        <Trans>
          <strong>Tip:</strong> start a name with an emoji. The list gets
          quicker to read.
        </Trans>
      </P>
      <More title={<Trans>Which twelve do I start with?</Trans>}>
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
      </More>
      <More title={<Trans>How do I merge two?</Trans>}>
        <P>
          <Trans>
            Delete the one you do not want. GuapWise asks which category gets
            its payments and its money.
          </Trans>
        </P>
      </More>
      <More title={<Trans>What makes a good name?</Trans>}>
        <P>
          <Trans>
            What the money is for, not where you spend it. Fun works better than
            Cinema and bars.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function Overspending() {
  return (
    <>
      <P>
        <Trans>
          You spent more than a category held, so its amount turned{' '}
          <strong>red</strong>. It happens. Cover it from another category.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              On Budget, click the <strong>red amount</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Under <strong>From</strong>, choose the category that gives the
              money.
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
            <Trans>On Budget, tap the red category.</Trans>
          </li>
          <li>
            <Trans>
              Tap <strong>Cover</strong>.
            </Trans>
          </li>
          <li>
            <Trans>Tap the category that gives the money.</Trans>
          </li>
        </Steps>
      </OnPhone>
      <Example>
        <Trans>
          Groceries had 200 and you spent 230. The missing 30 can come from Fun.
        </Trans>
      </Example>
      <More title={<Trans>What if I leave it red?</Trans>}>
        <P>
          <Trans>
            Next month&apos;s Unassigned pays for it, and the category starts
            again at zero. So you still pay, only without choosing how.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I picked the wrong category</Trans>}>
        <OnComputer>
          <P>
            <Trans>
              Press <strong>Undo</strong>. Moving money can always be reversed.
            </Trans>
          </P>
        </OnComputer>
        <OnPhone>
          <P>
            <Trans>
              Press the <strong>Undo</strong> arrow at the top. Moving money can
              always be reversed.
            </Trans>
          </P>
        </OnPhone>
      </More>
    </>
  );
}

export function ChangingThePlan() {
  return (
    <>
      <P>
        <Trans>
          A budget is not a promise you break. It is a plan you{' '}
          <strong>change</strong>, all the time.
        </Trans>
      </P>
      <P>
        <Trans>Every new month:</Trans>
      </P>
      <Steps>
        <li>
          <Trans>Cover what is still red.</Trans>
        </li>
        <li>
          <Trans>Go to the new month and assign until Unassigned is 0.</Trans>
        </li>
        <li>
          <Trans>
            Change the amounts that did not fit. Food was 330 three times? Then
            it is not 250.
          </Trans>
        </li>
      </Steps>
      <More title={<Trans>What happens to money that is left?</Trans>}>
        <P>
          <Trans>
            It stays in its category and waits there next month, as{' '}
            <strong>Carried over</strong>. A Holiday that gets 50 a month keeps
            growing.
          </Trans>
        </P>
      </More>
      <More title={<Trans>How long until it fits?</Trans>}>
        <P>
          <Trans>
            About three months. Then your numbers are real, not guesses.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function BufferDays() {
  return (
    <>
      <P>
        <Trans>
          Buffer days are how long your money waits between coming in and going
          out.
        </Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>A few days:</strong> you spend it almost as soon as it
            arrives.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Around 30:</strong> last month&apos;s income pays for this
            month. A calm place to be.
          </Trans>
        </li>
      </Points>
      <P>
        <Trans>
          To raise it, leave a little unspent each month. Watch the direction,
          not the score.
        </Trans>
      </P>
      <More title={<Trans>Where do I see it?</Trans>}>
        <P>
          <Trans>
            Open <strong>Insights</strong>, then <strong>Buffer days</strong>.
            It needs a few weeks of payments first.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function MoneyForLater() {
  return (
    <>
      <P>
        <Trans>
          Yearly insurance, December gifts, a new phone: divide the cost by the
          months until it is due, and put that aside.
        </Trans>
      </P>
      <Example>
        <Trans>
          360 in 12 months is 30 a month. A trip of 600 in 6 months is 100 a
          month.
        </Trans>
      </Example>
      <InNigeria>
        <Example>
          <Trans>
            Rent of ₦1,200,000 a year is ₦100,000 a month. School fees and aso
            ebi work the same way.
          </Trans>
        </Example>
      </InNigeria>
      <P>
        <Trans>GuapWise does the sum for you:</Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              Click the category&apos;s row on Budget, beside its name.
            </Trans>
          </li>
          <li>
            <Trans>
              Press <strong>Create target</strong> and choose{' '}
              <strong>Yearly</strong>, or <strong>Custom</strong> for a one-off.
            </Trans>
          </li>
          <li>
            <Trans>
              Type the amount and the date, then <strong>Save target</strong>.
            </Trans>
          </li>
        </Steps>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Tap the category on Budget, then <strong>Set a target</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Choose <strong>Yearly</strong>, or <strong>Custom</strong> for a
              one-off.
            </Trans>
          </li>
          <li>
            <Trans>
              Type the amount and the date, then <strong>Save target</strong>.
            </Trans>
          </li>
        </Steps>
      </OnPhone>
      <More title={<Trans>And then?</Trans>}>
        <P>
          <Trans>
            Each month the category says how much it needs. Quick fill,{' '}
            <strong>Fund targets</strong> fills it. More:{' '}
            <GuideLink to="targets">Targets</GuideLink>. Tight month?{' '}
            <GuideLink to="pause-target">Pause one</GuideLink>.
          </Trans>
        </P>
      </More>
    </>
  );
}
