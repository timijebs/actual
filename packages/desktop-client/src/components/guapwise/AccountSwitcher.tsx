import { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgCheveronDown } from '@actual-app/components/icons/v1';
import type { AccountEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccountBalances } from '#hooks/useAccountBalances';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';

import { GwPopover } from './GwPopover';
import { gw, scrollAreaClass } from './tokens';
import { useFx } from './useCurrency';

type AccountSwitcherProps = {
  /** The account being shown; undefined on the all-accounts screens. */
  currentId?: string;
};

const SEARCH_FROM = 8;

/**
 * A small arrow next to the register title. It opens a pop-up with every
 * open account (grouped like the sidebar), so you can jump between accounts
 * without going back to the sidebar.
 */
export function AccountSwitcher({ currentId }: AccountSwitcherProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const format = useFormat();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { data: accounts = [] } = useAccounts();

  const open = accounts
    .filter(a => !a.closed)
    .sort((a, b) => a.sort_order - b.sort_order);
  const balances = useAccountBalances(isOpen ? open.map(a => a.id) : []);
  const fx = useFx();
  const needle = search.trim().toLowerCase();
  const shown = needle
    ? open.filter(a => a.name.toLowerCase().includes(needle))
    : open;
  const onBudget = shown.filter(a => !a.offbudget);
  const offBudget = shown.filter(a => !!a.offbudget);

  const close = () => {
    setIsOpen(false);
    setSearch('');
  };
  const go = (path: string) => {
    close();
    void navigate(path);
  };

  const row = (a: AccountEntity) => (
    <button
      key={a.id}
      type="button"
      onClick={() => go(`/accounts/${a.id}`)}
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 16,
        width: '100%',
        padding: '7px 14px',
        border: 0,
        background: a.id === currentId ? gw.tile : 'transparent',
        color: a.id === currentId ? gw.gold : gw.text,
        fontSize: 14,
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <span>{a.name}</span>
      {balances[a.id] != null && (
        <PrivacyFilter>
          <FinancialText style={{ color: gw.muted }}>
            {format(fx.toBase(a.id, balances[a.id] ?? 0), 'financial')}
          </FinancialText>
        </PrivacyFilter>
      )}
    </button>
  );

  const heading = (label: string) => (
    <div
      style={{
        padding: '8px 14px 4px',
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: 0.6,
        color: gw.muted,
      }}
    >
      {label}
    </div>
  );

  return (
    <>
      <Button
        ref={triggerRef}
        variant="bare"
        aria-label={t('Switch account')}
        onPress={() => setIsOpen(true)}
      >
        <SvgCheveronDown style={{ width: 14, height: 14, color: gw.muted }} />
      </Button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={o => (o ? setIsOpen(true) : close())}
        placement="bottom start"
        width={280}
        maxHeight={420}
      >
        <div
          className={scrollAreaClass}
          style={{ maxHeight: 420, overflowY: 'auto', padding: '6px 0' }}
        >
          {open.length > SEARCH_FROM && (
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('Find an account')}
              style={{
                margin: '4px 14px 6px',
                width: 'calc(100% - 28px)',
                padding: '6px 10px',
                borderRadius: 8,
                border: `1px solid ${gw.line}`,
                background: gw.tile,
                color: gw.text,
              }}
            />
          )}
          {!needle && (
            <button
              type="button"
              onClick={() => go('/accounts')}
              style={{
                width: '100%',
                padding: '7px 14px',
                border: 0,
                background: !currentId ? gw.tile : 'transparent',
                color: !currentId ? gw.gold : gw.text,
                fontSize: 14,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <Trans>All accounts</Trans>
            </button>
          )}
          {onBudget.length > 0 && heading(t('ON BUDGET'))}
          {onBudget.map(row)}
          {offBudget.length > 0 && heading(t('OFF BUDGET'))}
          {offBudget.map(row)}
        </div>
      </GwPopover>
    </>
  );
}
