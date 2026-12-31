import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { q } from '@actual-app/core/shared/query';
import type {
  AccountEntity,
  CategoryEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccountBalances } from '#hooks/useAccountBalances';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useQuery } from '#hooks/useQuery';
import { useSelector } from '#redux';
import { envelopeBudget } from '#spreadsheet/bindings';

import { GwPopover } from './GwPopover';
import { loansSavedForIn } from './loanPlan';
import { Card, Divider, Line } from './SideCards';
import { EditorButton } from './TargetEditor';
import { gw, scrollAreaClass } from './tokens';
import { useFx } from './useCurrency';
import {
  isKeepType,
  keptSummary,
  movedAndStillThere,
  useAccountTypes,
  useCategoryAccounts,
  useSaveCategoryAccounts,
} from './usualAccounts';

/** At most this many chips on a Budget row; the rest are counted. */
const ROW_CHIPS = 2;

/**
 * The category's usual accounts as small chips beside its name on the
 * Budget, so you know which card to use. Hidden in the compact view and
 * with two months, where the name needs the room.
 */
export function AccountChips({ categoryId }: { categoryId: string }) {
  const { t } = useTranslation();
  const accounts = useCategoryAccounts(categoryId);
  if (accounts.length === 0) return null;
  const shown = accounts.slice(0, ROW_CHIPS);
  const more = accounts.length - shown.length;
  return (
    <span
      title={t('Usual accounts: {{names}}', {
        names: accounts.map(account => account.name).join(', '),
      })}
      style={{ display: 'flex', gap: 4, minWidth: 0, flexShrink: 1 }}
    >
      {shown.map(account => (
        <span key={account.id} className={chipClass}>
          {account.name}
        </span>
      ))}
      {more > 0 && <span className={chipClass}>+{more}</span>}
    </span>
  );
}

const chipClass = css({
  flexShrink: 1,
  minWidth: 0,
  maxWidth: 110,
  padding: '1px 7px',
  borderRadius: 999,
  background: gw.tile,
  color: gw.muted,
  fontSize: 11,
  fontWeight: 600,
  lineHeight: '16px',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

/**
 * The pane's "Accounts" card: which accounts the category is usually paid
 * from or kept in. For savings and investment accounts it also shows what
 * they hold next to what the category has set aside, and the gap.
 */
export function CategoryAccountsCard({
  category,
  month,
}: {
  category: CategoryEntity;
  month: string;
}) {
  const { t } = useTranslation();
  const accounts = useCategoryAccounts(category.id);
  const save = useSaveCategoryAccounts();
  const addRef = useRef<HTMLButtonElement>(null);
  const [isPicking, setIsPicking] = useState(false);
  const stored = useAccountBalances(accounts.map(account => account.id));
  // Accounts in another currency count in the budget's currency here.
  const fx = useFx();
  const balances: Record<string, number | null> = Object.fromEntries(
    Object.entries(stored).map(([id, balance]) => [
      id,
      balance == null ? null : fx.toBase(id, balance),
    ]),
  );
  const types = useAccountTypes(accounts, balances);
  const kept = accounts.filter(account => {
    const type = types.get(account.id);
    return type != null && isKeepType(type);
  });

  const setIds = (ids: string[]) => void save([category.id], ids);

  return (
    <Card
      title={t('Accounts')}
      action={
        <button
          ref={addRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isPicking}
          data-guide="usual-accounts"
          onClick={() => setIsPicking(true)}
          className={smallButtonClass}
        >
          {accounts.length > 0 ? <Trans>Change</Trans> : <Trans>Add</Trans>}
        </button>
      }
    >
      {accounts.length === 0 ? (
        <p style={{ margin: 0, fontSize: 14, color: gw.muted }}>
          <Trans>
            Which account do you usually pay these from, or keep this money in?
            Only a reminder: you can still use any account.
          </Trans>
        </p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {accounts.map(account => (
            <span
              key={account.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 4px 3px 10px',
                borderRadius: 999,
                background: gw.tile,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {account.name}
              <button
                type="button"
                aria-label={t('Remove {{name}}', { name: account.name })}
                onClick={() =>
                  setIds(
                    accounts
                      .filter(each => each.id !== account.id)
                      .map(each => each.id),
                  )
                }
                className={css({
                  display: 'grid',
                  placeItems: 'center',
                  width: 20,
                  height: 20,
                  padding: 0,
                  borderRadius: 999,
                  border: 0,
                  background: 'transparent',
                  color: gw.muted,
                  font: 'inherit',
                  fontSize: 14,
                  lineHeight: 1,
                  cursor: 'pointer',
                  '&:hover': { background: gw.tileHover, color: gw.text },
                })}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {kept.length > 0 && (
        <KeptBox
          categoryId={category.id}
          month={month}
          accounts={kept}
          balances={balances}
        />
      )}
      <AccountPicker
        triggerRef={addRef}
        isOpen={isPicking}
        onOpenChange={setIsPicking}
        title={t('Usual accounts')}
        selected={accounts.map(account => account.id)}
        onSave={setIds}
      />
    </Card>
  );
}

/**
 * What a category has set aside for the accounts its money is kept in,
 * what they hold, and the gap between the two. Needs the month's budget
 * sheet (SheetNameProvider) around it.
 */
export function useKeptNumbers(
  categoryId: string,
  month: string,
  accounts: AccountEntity[],
  balances: Record<string, number | null>,
) {
  const available =
    useEnvelopeSheetValue(envelopeBudget.catBalance(categoryId)) ?? 0;
  const offBudgetKey = accounts
    .filter(account => account.offbudget)
    .map(account => account.id)
    .join(',');
  // Money moved from this category into its off-budget accounts left the
  // budget, but it is still what the category set aside.
  const { data: transfers } = useQuery<{ date: string; amount: number }>(
    () =>
      offBudgetKey
        ? q('transactions')
            .filter({
              category: categoryId,
              'payee.transfer_acct': { $oneof: offBudgetKey.split(',') },
              date: { $lte: `${month}-31` },
            })
            .select(['date', 'amount'])
        : null,
    [categoryId, month, offBudgetKey],
  );
  // Until it repays the loan it was saved for: then it is gone.
  const fx = useFx();
  const loanKey = loansSavedForIn(
    categoryId,
    useSelector(state => state.prefs.synced),
  ).join(',');
  const { data: repayments } = useQuery<{
    date: string;
    amount: number;
    account: string;
  }>(
    () =>
      offBudgetKey && loanKey
        ? q('transactions')
            .filter({
              account: { $oneof: offBudgetKey.split(',') },
              'payee.transfer_acct': { $oneof: loanKey.split(',') },
              date: { $lte: `${month}-31` },
            })
            .select(['date', 'amount', 'account'])
        : null,
    [month, offBudgetKey, loanKey],
  );
  const moved = movedAndStillThere(
    (transfers ?? []).map(({ date, amount }) => ({ date, amount: -amount })),
    (repayments ?? []).map(({ date, amount, account }) => ({
      date,
      amount: -fx.toBase(account, amount),
    })),
  );
  return {
    available,
    moved,
    ...keptSummary({
      available,
      moved,
      balances: accounts.map(account => balances[account.id] ?? 0),
    }),
  };
}

/**
 * Savings and investment accounts linked to the category: what they hold,
 * what the category has set aside for them, and what is still to move.
 */
function KeptBox({
  categoryId,
  month,
  accounts,
  balances,
}: {
  categoryId: string;
  month: string;
  accounts: AccountEntity[];
  balances: Record<string, number | null>;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { moved, setAside, held, gap } = useKeptNumbers(
    categoryId,
    month,
    accounts,
    balances,
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        marginTop: 4,
        padding: '12px 14px',
        borderRadius: 12,
        background: gw.surfaceRaised,
      }}
    >
      {accounts.map(account => (
        <Line
          key={account.id}
          label={account.name}
          value={format(balances[account.id] ?? 0, 'financial')}
        />
      ))}
      <Divider />
      <Line label={t('In these accounts')} value={format(held, 'financial')} />
      <Line
        label={
          moved !== 0
            ? t('Set aside here (incl. moved)')
            : t('Set aside in this category')
        }
        value={format(setAside, 'financial')}
      />
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
          marginTop: 2,
          fontSize: 14,
          fontWeight: 600,
          color: gap > 0 ? gw.gold : gap < 0 ? gw.green : gw.text,
        }}
      >
        <span>
          {gap > 0 ? (
            <Trans>Still to move</Trans>
          ) : gap < 0 ? (
            <Trans>The accounts hold more</Trans>
          ) : (
            <Trans>All in place</Trans>
          )}
        </span>
        {gap !== 0 && (
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>
            <PrivacyFilter>{format(Math.abs(gap), 'financial')}</PrivacyFilter>
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * A small anchored list of open accounts to tick, grouped like the
 * sidebar. Saves only on Save, so a whole group can be set at once.
 */
export function AccountPicker({
  triggerRef,
  isOpen,
  onOpenChange,
  title,
  note,
  selected,
  onSave,
  placement = 'left top',
}: {
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  title: string;
  note?: string;
  selected: string[];
  onSave: (ids: string[]) => void;
  placement?: 'left top' | 'bottom start';
}) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement={placement}
      width={300}
    >
      {/* Mounted while open, so it starts from what is saved. */}
      {isOpen && (
        <PickerForm
          title={title}
          note={note}
          selected={selected}
          onCancel={() => onOpenChange(false)}
          onSave={ids => {
            onSave(ids);
            onOpenChange(false);
          }}
        />
      )}
    </GwPopover>
  );
}

function PickerForm({
  title,
  note,
  selected,
  onCancel,
  onSave,
}: {
  title: string;
  note?: string;
  selected: string[];
  onCancel: () => void;
  onSave: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const { data: accounts = [] } = useAccounts();
  const [picked, setPicked] = useState(selected);
  const open = accounts
    .filter(account => !account.closed)
    .sort((a, b) => a.sort_order - b.sort_order);
  const groups = [
    { label: t('Budget accounts'), items: open.filter(a => !a.offbudget) },
    { label: t('Tracking and loans'), items: open.filter(a => !!a.offbudget) },
  ].filter(group => group.items.length > 0);

  // Kept in the order shown: budget accounts first, like the sidebar.
  const order = groups.flatMap(group => group.items.map(a => a.id));
  const toggle = (id: string) =>
    setPicked(current =>
      current.includes(id)
        ? current.filter(each => each !== id)
        : order.filter(each => each === id || current.includes(each)),
    );

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        onSave(picked);
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>{title}</span>
        {note && <span style={{ fontSize: 13, color: gw.muted }}>{note}</span>}
      </div>
      <div
        className={scrollAreaClass}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxHeight: 300,
          overflowY: 'auto',
        }}
      >
        {groups.map(group => (
          <div
            key={group.label}
            role="group"
            aria-label={group.label}
            style={{ display: 'flex', flexDirection: 'column', gap: 2 }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 0.6,
                textTransform: 'uppercase',
                color: gw.muted,
                padding: '0 6px 2px',
              }}
            >
              {group.label}
            </span>
            {group.items.map(account => (
              <label
                key={account.id}
                className={css({
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 6px',
                  borderRadius: 8,
                  fontSize: 14,
                  cursor: 'pointer',
                  accentColor: gw.gold,
                  '&:hover': { background: gw.tile },
                })}
              >
                <input
                  type="checkbox"
                  checked={picked.includes(account.id)}
                  onChange={() => toggle(account.id)}
                />
                {account.name}
              </label>
            ))}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onCancel}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton isPrimary type="submit">
          <Trans>Save</Trans>
        </EditorButton>
      </div>
    </form>
  );
}

const smallButtonClass = css({
  border: 0,
  padding: '4px 8px',
  borderRadius: 8,
  background: 'transparent',
  color: gw.lilac,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  '&:hover': { background: gw.tile },
});
