import { Trans } from 'react-i18next';

import {
  GuideLink,
  More,
  OnComputer,
  OnPhone,
  P,
  Points,
  Steps,
} from '#components/guapwise/guides/GuideText';

export function Switching() {
  return (
    <>
      <P>
        <Trans>You know the idea already. Only some names are new here.</Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Unassigned:</strong> money without a purpose yet.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Quick fill:</strong> fill many categories in one go.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Needs money:</strong> short of its target.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Pause:</strong> let a target rest for a month.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Buffer days:</strong> how long your money waits before you
            spend it.
          </Trans>
        </li>
      </Points>
      <More title={<Trans>How do I bring my budget over?</Trans>}>
        <Steps>
          <li>
            <Trans>
              On a new device, choose <strong>Bring my budget over</strong>.
              Already in GuapWise? On a computer press the logo and{' '}
              <strong>All budgets</strong>, on a phone <strong>More</strong> and
              then <strong>Switch</strong>. Then <strong>Import file</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Choose where it comes from and follow the steps. It becomes a new
              budget, so nothing here is lost.
            </Trans>
          </li>
          <li>
            <Trans>
              A card on Budget compares the balances with your old app.
            </Trans>
          </li>
        </Steps>
      </More>
      <More title={<Trans>What can GuapWise do that may be new?</Trans>}>
        <P>
          <Trans>
            <GuideLink to="pay-in-n">Paying in 3 or 4</GuideLink>,{' '}
            <GuideLink to="refunds">refunds on the way</GuideLink>, the{' '}
            <GuideLink to="forecast">forecast</GuideLink>,{' '}
            <GuideLink to="currencies">other currencies</GuideLink> and{' '}
            <GuideLink to="connect-ai">your own AI</GuideLink>.
          </Trans>
        </P>
      </More>
      <More title={<Trans>When can I drop the old app?</Trans>}>
        <P>
          <Trans>
            Keep it beside GuapWise for a few weeks. You will trust the numbers
            sooner.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function FixingMistakes() {
  return (
    <>
      <OnComputer>
        <P>
          <Trans>
            You cannot break anything here. <strong>Undo</strong> takes back
            your last changes, one by one.
          </Trans>
        </P>
      </OnComputer>
      <OnPhone>
        <P>
          <Trans>
            You cannot break anything here. The arrow beside Help takes back
            your last changes, one by one. It is <strong>Undo</strong>, and{' '}
            <strong>More</strong> has it too.
          </Trans>
        </P>
      </OnPhone>
      <Points>
        <li>
          <Trans>
            <strong>Wrong category?</strong> Open the payment and choose
            another.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Balance is wrong?</strong>{' '}
            <GuideLink to="reconcile">Reconcile</GuideLink> shows the
            difference.
          </Trans>
        </li>
      </Points>
      <OnComputer>
        <Points>
          <li>
            <Trans>
              <strong>Same payment twice?</strong> Select both, press{' '}
              <strong>More</strong> and choose <strong>Merge</strong>.
            </Trans>
          </li>
        </Points>
      </OnComputer>
      <OnPhone>
        <Points>
          <li>
            <Trans>
              <strong>Same payment twice?</strong> Press and hold one, tap the
              other, then the three dots and <strong>Merge</strong>.
            </Trans>
          </li>
        </Points>
      </OnPhone>
      <More title={<Trans>The bank is linked to the wrong account</Trans>}>
        <P>
          <Trans>
            On a computer, open the account&apos;s menu (three dots) and choose{' '}
            <strong>Unlink account</strong>. You can also remove the payments
            the link brought in.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I want to start again</Trans>}>
        <P>
          <Trans>
            On a computer press the logo at the top of the sidebar and then{' '}
            <strong>New budget</strong>. On a phone press <strong>More</strong>,{' '}
            <strong>Switch</strong> and then <strong>Create new file</strong>.
            Your old budget stays in the list.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function BackupsGuide() {
  return (
    <>
      <P>
        <Trans>
          Unless you sign in somewhere, your budget lives only in this browser.
          A copy somewhere else keeps it safe.
        </Trans>
      </P>
      <OnComputer>
        <Steps>
          <li>
            <Trans>
              Make a new, empty folder, ideally in OneDrive, iCloud Drive or
              Google Drive.
            </Trans>
          </li>
          <li>
            <Trans>
              Open <strong>Settings</strong>, <strong>General</strong>. Under{' '}
              <strong>Backup folder</strong> press{' '}
              <strong>Choose folder</strong>.
            </Trans>
          </li>
        </Steps>
        <P>
          <Trans>
            GuapWise saves a copy there about once a day while it is open, and
            keeps the latest 14.
          </Trans>
        </P>
      </OnComputer>
      <OnPhone>
        <Steps>
          <li>
            <Trans>
              Tap <strong>More</strong>, <strong>Settings</strong>,{' '}
              <strong>General</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Tap <strong>Export data</strong> and keep the file somewhere safe.
            </Trans>
          </li>
        </Steps>
        <P>
          <Trans>A note on Budget reminds you about once a week.</Trans>
        </P>
      </OnPhone>
      <More title={<Trans>Which browsers can use a folder?</Trans>}>
        <P>
          <Trans>
            Chrome and Edge on a computer. Firefox, Safari and phones cannot.
            There, press <strong>Export data</strong> when the reminder shows.
          </Trans>
        </P>
      </More>
      <More title={<Trans>How do I get a copy back?</Trans>}>
        <Steps>
          <li>
            <Trans>
              On a computer press the logo at the top of the sidebar and{' '}
              <strong>All budgets</strong>, on a phone <strong>More</strong> and
              then <strong>Switch</strong>. Then <strong>Import file</strong>.
            </Trans>
          </li>
          <li>
            <Trans>
              Choose <strong>GuapWise backup</strong> and pick the zip file. It
              comes back as a new budget, so nothing is overwritten.
            </Trans>
          </li>
        </Steps>
      </More>
      <More title={<Trans>Are the copies protected?</Trans>}>
        <P>
          <Trans>
            Not by a password. Keep them where only you can reach them. The
            browser may also ask you now and then to <strong>Allow</strong> the
            folder again: a note on Budget says so.
          </Trans>
        </P>
      </More>
      <More title={<Trans>I am signed in</Trans>}>
        <P>
          <Trans>
            Then the budget is on a server too. Keep a copy of your own anyway:
            a mistake on one device reaches the others.
          </Trans>
        </P>
      </More>
    </>
  );
}

export function ConnectAiGuide() {
  return (
    <>
      <P>
        <Trans>
          Let your own Claude or ChatGPT see your budget. Ask if you can afford
          something, or send a photo of a receipt and say: add this.
        </Trans>
      </P>
      <Steps>
        <li>
          <Trans>
            Open <strong>Settings</strong>, <strong>Connect your AI</strong>,
            and press <strong>Connect Claude</strong>. Sign in on the page that
            opens.
          </Trans>
        </li>
        <li>
          <Trans>
            Choose <strong>Only look</strong>, or{' '}
            <strong>Look and change</strong>.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          It needs{' '}
          <GuideLink to="own-server">your own GuapWise server</GuideLink>.
        </Trans>
      </P>
      <More title={<Trans>What can it do?</Trans>}>
        <P>
          <Trans>
            Look: your month, bills, debts, net worth, and what a purchase would
            do to the weeks ahead.
          </Trans>
        </P>
        <P>
          <Trans>
            Change: payments, splits, money between categories, targets, bills,
            refunds, Pay in N, categories, payees, rules, notes and accounts. It
            can close an account, never delete one. Before bigger changes it
            shows you what would happen and asks.
          </Trans>
        </P>
        <P>
          <Trans>
            For a start, see <strong>Things to ask</strong> in Settings.
          </Trans>
        </P>
      </More>
      <More title={<Trans>ChatGPT or Gemini?</Trans>}>
        <P>
          <Trans>
            Settings shows the steps under the address. ChatGPT needs a plan
            that allows a custom server, on its website. Gemini takes one only
            in the US, for adults, in English.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Who stays in charge?</Trans>}>
        <P>
          <Trans>
            You do. It is off until you connect it, and you can hide accounts
            from it. Every change is listed under{' '}
            <strong>Changes made by AI</strong> with its own Undo.
          </Trans>
        </P>
      </More>
      <More title={<Trans>Can I trust it?</Trans>}>
        <P>
          <Trans>
            An AI can be wrong. Check what it added, as you would check a
            friend&apos;s sums.
          </Trans>
        </P>
      </More>
    </>
  );
}
