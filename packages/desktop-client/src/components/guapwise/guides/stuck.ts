import { useTranslation } from 'react-i18next';

import type { GuideId } from './guideIds';

export type StuckInfo = { problem: string; answer: string; guides: GuideId[] };

/** "I am stuck": what someone sees, what to do about it, where to read on. */
export function useStuck(): StuckInfo[] {
  const { t } = useTranslation();
  return [
    {
      problem: t('Unassigned is not zero'),
      answer: t(
        'Press Assign and give the money to your categories. If you do not know where, put it in savings for now.',
      ),
      guides: ['money-with-a-purpose'],
    },
    {
      problem: t('It says Assigned too much'),
      answer: t(
        'You gave out more than you have. Press Fix and take some back from a category.',
      ),
      guides: ['money-with-a-purpose'],
    },
    {
      problem: t('A category is red'),
      answer: t(
        'You spent more than it held. Click the red amount and cover it from another category.',
      ),
      guides: ['overspending'],
    },
    {
      problem: t('My balance does not match my bank'),
      answer: t(
        'Open the account, press Reconcile and type what your bank says. GuapWise shows the difference.',
      ),
      guides: ['reconcile'],
    },
    {
      problem: t('Transactions are missing'),
      answer: t(
        'Press Sync now in the account. If the bank link has ended, reconnect it. Banks can be a day behind.',
      ),
      guides: ['bring-transactions', 'bank-link-ends'],
    },
    {
      problem: t('I cannot find a payment'),
      answer: t(
        'Open All accounts and type the shop or the amount in Search. If a payment seems gone, check the dates under View.',
      ),
      guides: ['find-payments'],
    },
    {
      problem: t('The file from my bank looks wrong'),
      answer: t(
        'Choose another date format, or say which column holds what. Nothing is saved until you press Import at the bottom.',
      ),
      guides: ['import-file'],
    },
    {
      problem: t('GuapWise picks the wrong category'),
      answer: t(
        'Change it on the payment. If it keeps happening, look for the shop under Settings, Rules and change or delete its rule.',
      ),
      guides: ['rules'],
    },
    {
      problem: t('One shop has several names'),
      answer: t(
        'Open Settings, Payees. GuapWise points out names that look alike. You can also tick the names and merge them. On a phone, press Merge at the top first.',
      ),
      guides: ['payees', 'rules'],
    },
    {
      problem: t('Unassigned dropped when I added my credit card'),
      answer: t(
        'That is right. What you owe on the card is no longer free to spend: it is waiting to pay the card.',
      ),
      guides: ['credit-cards'],
    },
    {
      problem: t('A payment is there twice'),
      answer: t(
        'Select both and choose More, then Merge. If Merge is not there, delete one of them.',
      ),
      guides: ['fixing-mistakes'],
    },
    {
      problem: t('Moving money to savings counts as spending'),
      answer: t(
        'It should be a transfer. Select both sides and choose More, then Make transfer.',
      ),
      guides: ['transfers'],
    },
    {
      problem: t('I did something by mistake'),
      answer: t(
        'Press Undo until it is back: on Budget or in the account, and on a phone the arrow beside Help.',
      ),
      guides: ['fixing-mistakes'],
    },
    {
      problem: t('I cannot pay for everything this month'),
      answer: t(
        'Fund what must be paid first: home, food, power. Pause the targets that can wait a month.',
      ),
      guides: ['pause-target', 'first-budget'],
    },
    {
      problem: t('A bill caught me by surprise'),
      answer: t(
        'Cover it now from other categories. Then give it a target, so next time the money is waiting.',
      ),
      guides: ['money-for-later', 'scheduled-bills'],
    },
    {
      problem: t('I have not looked at it for weeks'),
      answer: t(
        'Nothing is broken. Bring in the new transactions, sort them, cover the red, and go on from today.',
      ),
      guides: ['weekly-five'],
    },
    {
      problem: t('A category is gone'),
      answer: t(
        'It may be hidden. Look for Hidden categories at the bottom of Budget, or press Undo if you just deleted it.',
      ),
      guides: ['categories'],
    },
    {
      problem: t('I am afraid of losing my budget'),
      answer: t(
        'Keep a copy somewhere else. In Chrome or Edge, choose a backup folder under Settings, General. Elsewhere, press Export data now and then.',
      ),
      guides: ['backups'],
    },
    {
      problem: t('My phone and my computer show different things'),
      answer: t(
        'Each device keeps its own budget until both are signed in to the same place. Check that both are, and that both are online.',
      ),
      guides: ['laptop-and-phone', 'privacy-phone'],
    },
    {
      problem: t('I lost a phone or laptop with my budget on it'),
      answer: t(
        'If it was signed in: on another device, open Settings, General, find Signed-in devices and sign the lost one out.',
      ),
      guides: ['privacy-phone'],
    },
  ];
}
