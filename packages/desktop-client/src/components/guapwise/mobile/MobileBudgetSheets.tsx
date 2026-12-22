import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import {
  AutoAssignList,
  useAutoAssignPreview,
} from '#components/guapwise/AutoAssign';
import { CategoryPane } from '#components/guapwise/CategoryPane';
import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { MobileSheet } from '#components/mobile/MobileSheet';
import { useCategories } from '#hooks/useCategories';
import { useNavigate } from '#hooks/useNavigate';
import { envelopeBudget } from '#spreadsheet/bindings';

type MobileCategorySheetProps = {
  categoryId: string;
  month: string;
  onEditCategory: (categoryId: string) => void;
};

/**
 * The phone version of the Budget's category pane: available amount,
 * target, Quick fill and notes in a sheet, then links to its transactions
 * and its settings.
 */
export function MobileCategorySheet({
  categoryId,
  month,
  onEditCategory,
}: MobileCategorySheetProps) {
  const navigate = useNavigate();
  const { data } = useCategories();
  const category = data?.list.find(each => each.id === categoryId);
  if (!category) {
    return null;
  }
  const { emoji, label } = splitEmoji(category.name);

  return (
    <MobileSheet
      name="guapwise-mobile-category"
      title={emoji ? `${emoji} ${label}` : label}
    >
      {({ close }) => (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: '0 16px 16px',
          }}
        >
          <CategoryPane category={category} month={month} showTitle={false} />
          <div style={{ display: 'flex', gap: 8 }}>
            <SheetButton
              onPress={() => {
                close();
                void navigate(`/categories/${category.id}?month=${month}`);
              }}
            >
              <Trans>Transactions</Trans>
            </SheetButton>
            <SheetButton
              onPress={() => {
                close();
                onEditCategory(category.id);
              }}
            >
              <Trans>Rename, hide or delete</Trans>
            </SheetButton>
          </div>
        </div>
      )}
    </MobileSheet>
  );
}

/** Quick fill for the whole month, opened from the Unassigned banner. */
export function MobileQuickFillSheet({ month }: { month: string }) {
  const { t } = useTranslation();
  const preview = useAutoAssignPreview(month, []);

  return (
    <MobileSheet name="guapwise-mobile-quick-fill" title={t('Quick fill')}>
      {({ close }) => (
        <div style={{ padding: '0 16px 16px' }}>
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
    </MobileSheet>
  );
}

/** Unassigned money for the month, for the phone Budget's banner. */
export function useUnassigned() {
  return useEnvelopeSheetValue(envelopeBudget.toBudget) ?? 0;
}

function SheetButton({
  onPress,
  children,
}: {
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={css({
        flex: 1,
        minHeight: 44,
        padding: '8px 12px',
        borderRadius: 12,
        border: `1px solid ${gw.line}`,
        background: gw.surfaceRaised,
        color: gw.text,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 500,
        cursor: 'pointer',
        '&:active': { background: gw.tile },
      })}
    >
      {children}
    </button>
  );
}
