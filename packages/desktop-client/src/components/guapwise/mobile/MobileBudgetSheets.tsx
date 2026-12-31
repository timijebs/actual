import { Trans, useTranslation } from 'react-i18next';

import {
  AutoAssignList,
  useAutoAssignPreview,
} from '#components/guapwise/AutoAssign';
import { PhoneSheet } from '#components/guapwise/phone/PhoneSheet';
import { gw } from '#components/guapwise/tokens';

/** Quick fill for the whole month, opened from the Unassigned banner. */
export function MobileQuickFillSheet({ month }: { month: string }) {
  const { t } = useTranslation();
  const preview = useAutoAssignPreview(month, []);

  return (
    <PhoneSheet name="guapwise-mobile-quick-fill" title={t('Quick fill')}>
      {({ close }) => (
        <div>
          <p style={{ margin: '0 0 12px', color: gw.muted, fontSize: 14 }}>
            <Trans>
              Fill every category at once. You can undo it straight after.
            </Trans>
          </p>
          <AutoAssignList
            month={month}
            preview={preview}
            selected={[]}
            onDone={close}
          />
        </div>
      )}
    </PhoneSheet>
  );
}
