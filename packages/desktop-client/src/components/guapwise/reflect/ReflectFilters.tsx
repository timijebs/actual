import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import type {
  AccountEntity,
  CategoryGroupEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';

import {
  matchRange,
  rangeMonths,
  REFLECT_RANGES,
  shiftRange,
} from './reflectData';
import type { ReflectRange } from './reflectData';
import { FilterButton, MenuRow } from './ReflectParts';

export function useRangeLabels(): Record<ReflectRange, string> {
  const { t } = useTranslation();
  return {
    'this-month': t('This month'),
    'last-month': t('Last month'),
    'latest-3': t('Latest 3 months'),
    'latest-6': t('Latest 6 months'),
    'latest-12': t('Latest 12 months'),
    'this-year': t('This year'),
    'last-year': t('Last year'),
    all: t('All dates'),
  };
}

/** "Nov 2026", or "Oct 2026 – Dec 2026" for a longer range. */
export function rangeText(start: string, end: string) {
  return start === end
    ? monthUtils.format(start, 'MMM yyyy')
    : `${monthUtils.format(start, 'MMM yyyy')} – ${monthUtils.format(end, 'MMM yyyy')}`;
}

/**
 * ‹ Nov 2026 › : the arrows step the whole range back or forward by its own
 * length; the label opens the presets.
 */
export function DateStepper({
  start,
  end,
  currentMonth,
  earliestMonth,
  onChange,
}: {
  start: string;
  end: string;
  currentMonth: string;
  earliestMonth: string;
  onChange: (start: string, end: string) => void;
}) {
  const { t } = useTranslation();
  const labels = useRangeLabels();
  const preset = matchRange(start, end, currentMonth, earliestMonth);
  const step = (direction: 1 | -1) => {
    const next = shiftRange(start, end, direction);
    onChange(next.start, next.end);
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <StepButton
        label={t('Previous period')}
        isDisabled={start <= earliestMonth}
        onPress={() => step(-1)}
      >
        <path d="M15 18l-6-6 6-6" />
      </StepButton>
      <FilterButton
        label={
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarIcon />
            {rangeText(start, end)}
          </span>
        }
        width={220}
      >
        {close => (
          <div role="menu">
            {REFLECT_RANGES.map(range => (
              <MenuRow
                key={range}
                kind="radio"
                label={labels[range]}
                isChecked={range === preset}
                onPress={() => {
                  const months = rangeMonths(
                    range,
                    currentMonth,
                    earliestMonth,
                  );
                  onChange(months.start, months.end);
                  close();
                }}
              />
            ))}
          </div>
        )}
      </FilterButton>
      <StepButton
        label={t('Next period')}
        isDisabled={end >= currentMonth}
        onPress={() => step(1)}
      >
        <path d="M9 18l6-6-6-6" />
      </StepButton>
    </div>
  );
}

function StepButton({
  label,
  isDisabled,
  onPress,
  children,
}: {
  label: string;
  isDisabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={isDisabled}
      onClick={onPress}
      className={css({
        width: 36,
        height: 36,
        display: 'grid',
        placeItems: 'center',
        borderRadius: 999,
        border: `1px solid ${gw.line}`,
        background: gw.surfaceRaised,
        color: gw.text,
        cursor: 'pointer',
        '&:hover:not(:disabled)': { borderColor: gw.gold, color: gw.gold },
        '&:disabled': { opacity: 0.35, cursor: 'default' },
      })}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </button>
  );
}

function CalendarIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}

function toggle(list: string[], ids: string[], isOn: boolean) {
  return isOn
    ? [...new Set([...list, ...ids])]
    : list.filter(id => !ids.includes(id));
}

/** `null` means "all", so new accounts and categories are included later. */
function normalise(selected: string[], all: string[]) {
  return selected.length === all.length ? null : selected;
}

export function AccountsFilter({
  accounts,
  value,
  onChange,
}: {
  accounts: AccountEntity[];
  value: string[] | null;
  onChange: (value: string[] | null) => void;
}) {
  const { t } = useTranslation();
  const open = accounts.filter(account => !account.closed);
  const allIds = open.map(account => account.id);
  const selected = value ?? allIds;
  const budget = open.filter(account => !account.offbudget);
  const tracking = open.filter(account => account.offbudget);

  const label =
    value == null
      ? t('All accounts')
      : selected.length === 1
        ? (open.find(account => account.id === selected[0])?.name ??
          t('1 account'))
        : t('{{count}} accounts', { count: selected.length });

  const section = (title: string, list: AccountEntity[]) => {
    if (list.length === 0) return null;
    const ids = list.map(account => account.id);
    const count = ids.filter(id => selected.includes(id)).length;
    return (
      <>
        <MenuRow
          label={title}
          isBold
          isChecked={count === ids.length}
          isIndeterminate={count > 0 && count < ids.length}
          onPress={() =>
            onChange(
              normalise(toggle(selected, ids, count < ids.length), allIds),
            )
          }
        />
        {list.map(account => (
          <MenuRow
            key={account.id}
            indent={18}
            label={account.name}
            isChecked={selected.includes(account.id)}
            onPress={() =>
              onChange(
                normalise(
                  toggle(
                    selected,
                    [account.id],
                    !selected.includes(account.id),
                  ),
                  allIds,
                ),
              )
            }
          />
        ))}
      </>
    );
  };

  return (
    <FilterButton label={label} isActive={value != null}>
      {() => (
        <div role="menu">
          <MenuRow
            label={t('All accounts')}
            isBold
            isChecked={value == null}
            isIndeterminate={value != null && value.length > 0}
            onPress={() => onChange(value == null ? [] : null)}
          />
          <Divider />
          {section(t('Budget'), budget)}
          {section(t('Tracking'), tracking)}
        </div>
      )}
    </FilterButton>
  );
}

export function CategoriesFilter({
  groups,
  value,
  onChange,
}: {
  groups: CategoryGroupEntity[];
  value: string[] | null;
  onChange: (value: string[] | null) => void;
}) {
  const { t } = useTranslation();
  const visible = groups.filter(group => !group.is_income);
  const allIds = visible.flatMap(group =>
    (group.categories ?? []).map(category => category.id),
  );
  const selected = value ?? allIds;

  const label =
    value == null
      ? t('All categories')
      : t('{{count}} categories', { count: selected.length });

  return (
    <FilterButton label={label} isActive={value != null} width={300}>
      {() => (
        <div role="menu">
          <MenuRow
            label={t('All categories')}
            isBold
            isChecked={value == null}
            isIndeterminate={value != null && value.length > 0}
            onPress={() => onChange(value == null ? [] : null)}
          />
          <Divider />
          {visible.map(group => {
            const ids = (group.categories ?? []).map(category => category.id);
            if (ids.length === 0) return null;
            const count = ids.filter(id => selected.includes(id)).length;
            return (
              <div key={group.id}>
                <MenuRow
                  label={group.name}
                  isBold
                  isChecked={count === ids.length}
                  isIndeterminate={count > 0 && count < ids.length}
                  onPress={() =>
                    onChange(
                      normalise(
                        toggle(selected, ids, count < ids.length),
                        allIds,
                      ),
                    )
                  }
                />
                {(group.categories ?? []).map(category => {
                  const { emoji, label: name } = splitEmoji(category.name);
                  return (
                    <MenuRow
                      key={category.id}
                      indent={18}
                      label={emoji ? `${emoji} ${name}` : name}
                      isChecked={selected.includes(category.id)}
                      onPress={() =>
                        onChange(
                          normalise(
                            toggle(
                              selected,
                              [category.id],
                              !selected.includes(category.id),
                            ),
                            allIds,
                          ),
                        )
                      }
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </FilterButton>
  );
}

function Divider() {
  return <div style={{ height: 1, background: gw.line, margin: '6px 4px' }} />;
}
