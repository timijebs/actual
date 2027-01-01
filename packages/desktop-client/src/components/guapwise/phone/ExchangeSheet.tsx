import { useTranslation } from 'react-i18next';

import { ExchangeDetails } from '#components/guapwise/ExchangeRates';

import { PhoneSheet } from './PhoneSheet';

/** What exchange rates did this month, from the Unassigned card. */
export function ExchangeSheet({ month }: { month: string }) {
  const { t } = useTranslation();
  return (
    <PhoneSheet
      name="guapwise-phone-exchange"
      title={t('Exchange rates')}
      isTitleHidden
    >
      {({ close }) => <ExchangeDetails month={month} onDone={close} />}
    </PhoneSheet>
  );
}
