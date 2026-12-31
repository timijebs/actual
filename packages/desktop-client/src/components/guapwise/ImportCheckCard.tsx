import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import type { ImportCheck } from '@actual-app/core/server/importers/ynab5-check';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';
import type { TFunction } from 'i18next';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { PhoneIcon } from './phone/icons';
import { gw } from './tokens';

/** How many differing lines each list shows before "and N more". */
const SHOWN = 4;

/**
 * Reads the pref the import wrote; anything unreadable counts as no card.
 */
export function parseImportCheck(
  value: string | undefined,
): ImportCheck | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ImportCheck> | null;
    if (
      parsed?.version !== 1 ||
      !parsed.accounts ||
      !parsed.categoryMonths ||
      !parsed.unassigned
    ) {
      return null;
    }
    return parsed as ImportCheck;
  } catch {
    return null;
  }
}

function fieldLabel(
  t: TFunction,
  field: ImportCheck['categoryMonths']['differing'][number]['field'],
) {
  if (field === 'budgeted') return t('Assigned');
  if (field === 'spent') return t('Spent');
  return t('Available');
}

/**
 * Shown once on the Budget screen after an import. It says how the numbers
 * in GuapWise compare with the file that was imported, so the first import
 * can be trusted. "Got it" clears the stored result and the card goes away.
 */
export function ImportCheckCard() {
  const { t } = useTranslation();
  const format = useFormat();
  const [stored, setStored] = useSyncedPref('guapwise-import-check');
  // Until it is folded or unfolded, only real differences show at once
  const [openChoice, setIsOpen] = useState<boolean | null>(null);
  const check = parseImportCheck(stored);
  if (!check) {
    return null;
  }

  const { accounts, categoryMonths, unassigned } = check;
  const allMatch =
    accounts.matching === accounts.total &&
    categoryMonths.matching === categoryMonths.total &&
    unassigned.matching === unassigned.total;

  const onlyUnassignedDiffers =
    accounts.matching === accounts.total &&
    categoryMonths.matching === categoryMonths.total;

  const isOpen = openChoice ?? !(allMatch || onlyUnassignedDiffers);

  const money = (amount: number) => (
    <FinancialText>{format(amount, 'financial')}</FinancialText>
  );
  const monthName = (month: string) => monthUtils.format(month, 'MMMM yyyy');

  const stat = (matching: number, total: number, label: string) => (
    <div
      className={css({
        flex: 1,
        minWidth: 'min(150px, 100%)',
        padding: '8px 12px',
        borderRadius: 10,
        background: gw.tile,
      })}
    >
      <div
        className={css({
          fontSize: 18,
          fontWeight: 700,
          color: matching === total ? gw.green : gw.gold,
        })}
      >
        <FinancialText>
          {matching} / {total}
        </FinancialText>
      </div>
      <div className={css({ fontSize: 13, color: gw.muted })}>{label}</div>
    </div>
  );

  const more = (differing: unknown[], total: number, matching: number) => {
    const hidden = total - matching - Math.min(differing.length, SHOWN);
    return hidden > 0 ? (
      <li>{t('and {{number}} more', { number: hidden })}</li>
    ) : null;
  };

  return (
    <section
      aria-label={t('Import check')}
      className={css({
        boxSizing: 'border-box',
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: '12px 14px 12px 18px',
        borderRadius: 20,
        background: gw.surface,
        color: gw.text,
        fontSize: 14,
        lineHeight: 1.45,
      })}
    >
      <div
        className={css({
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          flexWrap: 'wrap',
          gap: 12,
        })}
      >
        <span
          aria-hidden="true"
          className={css({ color: allMatch ? gw.green : gw.gold })}
        >
          <PhoneIcon name={allMatch ? 'check' : 'list'} size={20} />
        </span>
        <div
          className={css({
            flex: '1 1 210px',
            fontSize: 15,
            fontWeight: 600,
          })}
        >
          {allMatch ? (
            <Trans>Import check: everything matches</Trans>
          ) : onlyUnassignedDiffers ? (
            <Trans>Import check: accounts and categories match</Trans>
          ) : (
            <Trans>Import check: a few numbers differ</Trans>
          )}
        </div>
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className={css({
            flexShrink: 0,
            padding: '6px 12px',
            border: 0,
            borderRadius: 10,
            background: 'transparent',
            color: gw.muted,
            font: 'inherit',
            fontWeight: 600,
            cursor: 'pointer',
            '&:hover': { background: gw.tile, color: gw.text },
          })}
        >
          {isOpen ? <Trans>Hide details</Trans> : <Trans>Show details</Trans>}
        </button>
        <button
          type="button"
          onClick={() => setStored('')}
          className={css({
            flexShrink: 0,
            padding: '6px 16px',
            border: 0,
            borderRadius: 10,
            background: gw.gold,
            color: gw.onGold,
            font: 'inherit',
            fontWeight: 600,
            cursor: 'pointer',
            '&:hover': { background: gw.goldHover },
          })}
        >
          <Trans>Got it</Trans>
        </button>
      </div>

      {isOpen && (
        <>
          <div className={css({ display: 'flex', flexWrap: 'wrap', gap: 10 })}>
            {stat(accounts.matching, accounts.total, t('accounts match'))}
            {stat(
              categoryMonths.matching,
              categoryMonths.total,
              t('category-months match (Assigned, Spent, Available)'),
            )}
            {stat(
              unassigned.matching,
              unassigned.total,
              t('months with the same Unassigned'),
            )}
          </div>

          {allMatch && (
            <div className={css({ color: gw.muted })}>
              <Trans>
                Every account balance and every month of your budget is the same
                as in the file you imported.
              </Trans>
            </div>
          )}

          {accounts.differing.length > 0 && (
            <div>
              <div className={css({ fontWeight: 600 })}>
                <Trans>Accounts to look at</Trans>
              </div>
              <ul className={css({ margin: '4px 0 0', paddingLeft: 20 })}>
                {accounts.differing.slice(0, SHOWN).map(item => (
                  <li key={item.name}>
                    {item.name}: <Trans>file</Trans> {money(item.expected)},{' '}
                    <Trans>GuapWise</Trans>{' '}
                    {item.actual === null ? t('not found') : money(item.actual)}
                  </li>
                ))}
                {more(accounts.differing, accounts.total, accounts.matching)}
              </ul>
            </div>
          )}

          {categoryMonths.differing.length > 0 && (
            <div>
              <div className={css({ fontWeight: 600 })}>
                <Trans>Categories to look at</Trans>
              </div>
              <ul className={css({ margin: '4px 0 0', paddingLeft: 20 })}>
                {categoryMonths.differing.slice(0, SHOWN).map(item => (
                  <li key={`${item.month}-${item.name}`}>
                    {item.name}, {monthName(item.month)}:{' '}
                    {fieldLabel(t, item.field)} <Trans>file</Trans>{' '}
                    {money(item.expected)}, <Trans>GuapWise</Trans>{' '}
                    {money(item.actual)}
                  </li>
                ))}
                {more(
                  categoryMonths.differing,
                  categoryMonths.total,
                  categoryMonths.matching,
                )}
              </ul>
            </div>
          )}

          {unassigned.differing.length > 0 && (
            <div>
              <div className={css({ fontWeight: 600 })}>
                <Trans>Unassigned differs in</Trans>
              </div>
              <ul className={css({ margin: '4px 0 0', paddingLeft: 20 })}>
                {unassigned.differing.slice(0, SHOWN).map(item => (
                  <li key={item.month}>
                    {monthName(item.month)}: <Trans>file</Trans>{' '}
                    {money(item.expected)}, <Trans>GuapWise</Trans>{' '}
                    {money(item.actual)}
                  </li>
                ))}
                {more(
                  unassigned.differing,
                  unassigned.total,
                  unassigned.matching,
                )}
              </ul>
              <div className={css({ marginTop: 6, color: gw.muted })}>
                <Trans>
                  This usually comes from a credit card spent beyond what was
                  set aside for it. The old app leaves that as card debt and
                  does not touch the next month's Unassigned; GuapWise takes it
                  out of the next month's Unassigned.
                </Trans>{' '}
                {unassigned.matchesFrom &&
                  t('From {{month}} on, every month matches.', {
                    month: monthName(unassigned.matchesFrom),
                  })}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
