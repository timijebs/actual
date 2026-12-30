import { Trans } from 'react-i18next';

import {
  GuideLink,
  H,
  P,
  Points,
  Steps,
} from '#components/guapwise/guides/GuideText';

export function Switching() {
  return (
    <>
      <H>
        <Trans>What stays the same</Trans>
      </H>
      <P>
        <Trans>
          If your last app had you give all your money a purpose, you know the
          idea already: categories, targets, and covering what you overspend.
        </Trans>
      </P>
      <H>
        <Trans>What things are called here</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            <strong>Unassigned:</strong> money you have not given a purpose yet.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Quick fill:</strong> filling many categories in one go.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Needs money:</strong> categories that are short of their
            target.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Pause:</strong> letting a target rest for a month.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Buffer days:</strong> how long your money waits before you
            spend it.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>What may be new</Trans>
      </H>
      <P>
        <Trans>
          <GuideLink to="pay-in-n">Paying in 3 or 4</GuideLink>,{' '}
          <GuideLink to="refunds">refunds on the way</GuideLink>, the{' '}
          <GuideLink to="forecast">forecast</GuideLink>,{' '}
          <GuideLink to="currencies">accounts in other currencies</GuideLink>,
          and <GuideLink to="connect-ai">your own AI</GuideLink>.
        </Trans>
      </P>
      <H>
        <Trans>Bringing your budget over</Trans>
      </H>
      <Steps>
        <li>
          <Trans>
            Press the logo at the top of the sidebar (
            <strong>Switch file</strong>
            ), then <strong>Import file</strong>. On a new device, choose{' '}
            <strong>Bring my budget over</strong> on the first screen.
          </Trans>
        </li>
        <li>
          <Trans>
            Choose where it comes from and follow the steps. It becomes a new
            budget, so what you already have here is safe.
          </Trans>
        </li>
        <li>
          <Trans>
            A card on Budget then compares the balances with your old app, so
            you can see that everything came across.
          </Trans>
        </li>
      </Steps>
      <P>
        <Trans>
          Keep the old app next to GuapWise for a few weeks. You will trust the
          numbers sooner.
        </Trans>
      </P>
    </>
  );
}

export function FixingMistakes() {
  return (
    <>
      <P>
        <Trans>You cannot break anything here that you cannot repair.</Trans>
      </P>
      <Points>
        <li>
          <Trans>
            <strong>Undo</strong> takes back your last changes one by one, on
            Budget and in every account. On a keyboard: Ctrl or Cmd and Z.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Deleted something?</strong> Undo first.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Wrong category?</strong> Click it and choose another one.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Balance is wrong?</strong> Open the account and press{' '}
            <strong>Reconcile</strong>. Type what your bank says and GuapWise
            shows the difference.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Same payment twice?</strong> Select both, press{' '}
            <strong>More</strong> and choose <strong>Merge</strong>, or delete
            one.
          </Trans>
        </li>
        <li>
          <Trans>
            <strong>Bank linked to the wrong account?</strong> Open the
            account&apos;s menu (three dots) and choose{' '}
            <strong>Unlink account</strong>. You can also remove the
            transactions the link brought in.
          </Trans>
        </li>
      </Points>
      <H>
        <Trans>Starting again</Trans>
      </H>
      <P>
        <Trans>
          Sometimes a clean start is easier. Press the logo at the top of the
          sidebar, then <strong>Create new file</strong>. Your old budget stays
          in the list, so you can always go back to it.
        </Trans>
      </P>
    </>
  );
}

export function ConnectAiGuide() {
  return (
    <>
      <P>
        <Trans>
          If you use Claude or ChatGPT, you can let it see your budget. Ask it
          where your money went, or show it a photo of a receipt and say: add
          this and split it into groceries and household.
        </Trans>
      </P>
      <P>
        <Trans>
          Set it up under <strong>Settings</strong>,{' '}
          <strong>Connect your AI</strong>. It needs your own GuapWise server.
        </Trans>
      </P>
      <H>
        <Trans>You stay in charge</Trans>
      </H>
      <Points>
        <li>
          <Trans>
            It is off until you connect it, and it is your own AI account, with
            its own rules about your data.
          </Trans>
        </li>
        <li>
          <Trans>
            You choose whether it may <strong>only look</strong> or{' '}
            <strong>look and change</strong>. You can hide accounts from it.
          </Trans>
        </li>
        <li>
          <Trans>
            If it may change things, it does so straight away. Every change is
            listed under <strong>Changes made by AI</strong>, each with its own
            Undo.
          </Trans>
        </li>
        <li>
          <Trans>You can disconnect it at any moment.</Trans>
        </li>
      </Points>
      <P>
        <Trans>
          An AI can be wrong. Check what it added, just as you would check a
          friend&apos;s sums.
        </Trans>
      </P>
    </>
  );
}
