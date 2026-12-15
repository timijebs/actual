import { useEffect, useRef, useState } from 'react';
import type {
  CSSProperties,
  Dispatch,
  ReactNode,
  RefObject,
  SetStateAction,
} from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { listen, send } from '@actual-app/core/platform/client/connection';
import type {
  RefundInfo,
  RefundList,
  RefundStatus,
  RefundTransaction,
} from '@actual-app/core/server/schedules/guapwise-refunds';
import { splitRefundMark } from '@actual-app/core/shared/guapwise-refunds';
import type { RefundMark } from '@actual-app/core/shared/guapwise-refunds';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';

import { errorText } from './errorText';
import { GwPopover } from './GwPopover';
import { Card } from './SideCards';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';

const MARK_COLOURS: Record<RefundMark, { color: string; background: string }> =
  {
    due: { color: gw.lilac, background: gw.lilacSoft },
    part: { color: gw.lilac, background: gw.lilacSoft },
    done: { color: gw.green, background: gw.greenSoft },
    refund: { color: gw.green, background: gw.greenSoft },
  };

/**
 * Shows a note with its refund part ("Refund due", "Refunded", "Refund") as
 * a badge, so refunds stand out on every transaction screen.
 */
export function RefundNote({
  notes,
  renderRest,
}: {
  notes: string;
  renderRest: (text: string) => ReactNode;
}) {
  const { t } = useTranslation();
  const parts = splitRefundMark(notes);
  if (!parts) {
    return renderRest(notes);
  }
  const label: Record<RefundMark, string> = {
    due: t('Refund due'),
    part: t('Part refunded'),
    done: t('Refunded'),
    refund: t('Refund'),
  };
  const { color, background } = MARK_COLOURS[parts.mark];
  return (
    <>
      <span
        style={{
          display: 'inline-block',
          padding: '1px 8px',
          marginRight: 4,
          borderRadius: 999,
          background,
          color,
          border: `1px solid ${color}`,
          fontSize: 12,
          fontWeight: 600,
          lineHeight: '18px',
          whiteSpace: 'nowrap',
          verticalAlign: 'middle',
        }}
      >
        {label[parts.mark]}
      </span>
      {parts.rest && renderRest(parts.rest)}
    </>
  );
}

/** Bumps `setVersion` when transactions change (a sync, an undo, a refund). */
function useReloadOnChange(setVersion: Dispatch<SetStateAction<number>>) {
  useEffect(() => {
    const reload = () => setVersion(v => v + 1);
    const offSync = listen('sync-event', event => {
      if (
        (event.type === 'success' || event.type === 'applied') &&
        event.tables.some(
          table => table === 'transactions' || table === 'preferences',
        )
      ) {
        reload();
      }
    });
    const offUndo = listen('undo-event', reload);
    return () => {
      offSync();
      offUndo();
    };
  }, [setVersion]);
}

function useOpenTransaction() {
  const navigate = useNavigate();
  return (id: string) =>
    void navigate('/accounts', {
      state: {
        goBack: true,
        focusTransactionId: id,
        selectFocusedTransaction: true,
      },
    });
}

type RefundPopoverProps = {
  triggerRef: RefObject<HTMLElement | null>;
  transactionId: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  placement?: 'top' | 'bottom' | 'left' | 'right' | 'bottom start';
  /** After a change, e.g. to clear the selection. */
  onChanged?: () => void;
};

/**
 * The refund pop-up for one transaction: a purchase (mark it "refund due",
 * see what came back, link a refund found) or money coming back (link it to
 * the purchase it pays back).
 */
export function RefundPopover({
  triggerRef,
  transactionId,
  isOpen,
  onOpenChange,
  placement = 'top',
  onChanged,
}: RefundPopoverProps) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement={placement}
      width={400}
      maxHeight={520}
      style={{ padding: 18 }}
    >
      <RefundDetails
        transactionId={transactionId}
        onChanged={() => onChanged?.()}
        onClose={() => onOpenChange(false)}
      />
    </GwPopover>
  );
}

function RefundDetails({
  transactionId,
  onChanged,
  onClose,
}: {
  transactionId: string;
  onChanged: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [info, setInfo] = useState<RefundInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    send('guapwise/refund-info', { transactionId }).then(
      result => isCurrent && setInfo(result),
      (e: unknown) => isCurrent && setError(errorText(e, '')),
    );
    return () => {
      isCurrent = false;
    };
  }, [transactionId, version]);

  const run = async (action: () => Promise<unknown>, close = false) => {
    setIsBusy(true);
    try {
      await action();
      onChanged();
      if (close) {
        onClose();
      } else {
        setVersion(v => v + 1);
      }
    } catch (e) {
      setError(errorText(e, t('Something went wrong')));
    } finally {
      setIsBusy(false);
    }
  };

  if (error != null) {
    return (
      <p style={{ margin: 0, color: gw.red, fontSize: 14 }}>
        {error || t('Something went wrong')}
      </p>
    );
  }
  if (!info) {
    return (
      <p style={{ margin: 0, color: gw.muted, fontSize: 14 }}>
        <Trans>Loading…</Trans>
      </p>
    );
  }
  if (info.kind === 'purchase') {
    return (
      <PurchaseRefund
        status={info.status}
        isBusy={isBusy}
        run={run}
        onClose={onClose}
      />
    );
  }
  return <IncomingRefund info={info} isBusy={isBusy} run={run} />;
}

type Run = (action: () => Promise<unknown>, close?: boolean) => Promise<void>;

function PurchaseRefund({
  status,
  isBusy,
  run,
  onClose,
}: {
  status: RefundStatus;
  isBusy: boolean;
  run: Run;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const [amount, setAmount] = useState(() => format.forEdit(status.expected));
  const [isEditing, setIsEditing] = useState(!status.isTracked);
  const { purchase } = status;
  const cents = format.fromEdit(amount, 0) ?? 0;
  const isAmountValid = cents > 0;

  const expect = () =>
    run(
      () =>
        send('guapwise/refund-expect', {
          transactionId: purchase.id,
          amount: cents,
        }),
      !status.isTracked,
    ).then(() => setIsEditing(false));

  const title = !status.isTracked
    ? t('Expect a refund')
    : status.left > 0
      ? status.refunded > 0
        ? t('Part refunded')
        : t('Refund due')
      : t('Refunded');

  return (
    <div style={columnStyle}>
      <Heading title={title} transaction={purchase} />

      {status.isTracked && (
        <>
          <ProgressBar value={status.refunded / Math.max(1, status.expected)} />
          <div style={splitLineStyle}>
            <span>
              {t('{{refunded}} of {{expected}} back', {
                refunded: format(status.refunded, 'financial'),
                expected: format(status.expected, 'financial'),
              })}
            </span>
            {status.left > 0 && (
              <span>
                {status.daysWaiting === 0
                  ? t('Marked today')
                  : status.daysWaiting === 1
                    ? t('Waiting 1 day')
                    : t('Waiting {{number}} days', {
                        number: status.daysWaiting,
                      })}
              </span>
            )}
          </div>
        </>
      )}

      {status.refunds.length > 0 && (
        <Section title={t('Came back')}>
          {status.refunds.map(refund => (
            <TransactionRow
              key={refund.id}
              transaction={refund}
              action={
                <SmallButton
                  isDisabled={isBusy}
                  onPress={() =>
                    void run(() =>
                      send('guapwise/refund-unlink', {
                        purchaseId: purchase.id,
                        refundId: refund.id,
                      }),
                    )
                  }
                >
                  <Trans>Unlink</Trans>
                </SmallButton>
              }
            />
          ))}
        </Section>
      )}

      {status.candidates.length > 0 && (
        <Section
          title={
            status.isTracked ? t('Looks like it came back') : t('Already back?')
          }
        >
          {status.candidates.map(candidate => (
            <TransactionRow
              key={candidate.id}
              transaction={candidate}
              action={
                <SmallButton
                  isPrimary
                  isDisabled={isBusy}
                  onPress={() =>
                    void run(() =>
                      send('guapwise/refund-link', {
                        purchaseId: purchase.id,
                        refundId: candidate.id,
                      }),
                    )
                  }
                >
                  <Trans>Link</Trans>
                </SmallButton>
              }
            />
          ))}
        </Section>
      )}

      {isEditing ? (
        <form
          onSubmit={event => {
            event.preventDefault();
            if (isAmountValid) void expect();
          }}
          style={columnStyle}
        >
          <Field label={t('What you expect back')}>
            <input
              className={inputClass}
              inputMode="decimal"
              value={amount}
              onChange={event => setAmount(event.target.value)}
              onFocus={event => event.target.select()}
              aria-label={t('What you expect back')}
            />
          </Field>
          {!status.isTracked && (
            <p style={hintStyle}>
              <Trans>
                It stays in its category for now. When the money comes back,
                GuapWise finds it and puts it back in the same category.
              </Trans>
            </p>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <EditorButton
              onPress={() =>
                status.isTracked ? setIsEditing(false) : onClose()
              }
            >
              <Trans>Cancel</Trans>
            </EditorButton>
            <EditorButton
              type="submit"
              isPrimary
              isDisabled={!isAmountValid || isBusy}
            >
              {status.isTracked ? (
                <Trans>Save</Trans>
              ) : (
                <Trans>Mark refund due</Trans>
              )}
            </EditorButton>
          </div>
        </form>
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          {status.left > 0 && (
            <EditorButton
              isDisabled={isBusy}
              onPress={() => {
                setAmount(format.forEdit(status.expected));
                setIsEditing(true);
              }}
            >
              <Trans>Change amount</Trans>
            </EditorButton>
          )}
          {status.left > 0 ? (
            <EditorButton
              isDisabled={isBusy}
              onPress={() =>
                void run(
                  () =>
                    send('guapwise/refund-stop', { purchaseId: purchase.id }),
                  true,
                )
              }
            >
              {status.refunded > 0 ? (
                <Trans>No more coming</Trans>
              ) : (
                <Trans>No refund coming</Trans>
              )}
            </EditorButton>
          ) : (
            <EditorButton onPress={onClose}>
              <Trans>Close</Trans>
            </EditorButton>
          )}
        </div>
      )}
    </div>
  );
}

function IncomingRefund({
  info,
  isBusy,
  run,
}: {
  info: Extract<RefundInfo, { kind: 'refund' }>;
  isBusy: boolean;
  run: Run;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const openTransaction = useOpenTransaction();
  const { refund, status, options } = info;

  if (status) {
    return (
      <div style={columnStyle}>
        <Heading title={t('Refund')} transaction={refund} />
        <Section title={t('Pays back')}>
          <TransactionRow
            transaction={status.purchase}
            onPress={() => openTransaction(status.purchase.id)}
            action={
              <SmallButton
                isDisabled={isBusy}
                onPress={() =>
                  void run(
                    () =>
                      send('guapwise/refund-unlink', {
                        purchaseId: status.purchase.id,
                        refundId: refund.id,
                      }),
                    true,
                  )
                }
              >
                <Trans>Unlink</Trans>
              </SmallButton>
            }
          />
        </Section>
        <div style={splitLineStyle}>
          <span>
            {t('{{refunded}} of {{expected}} back', {
              refunded: format(status.refunded, 'financial'),
              expected: format(status.expected, 'financial'),
            })}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div style={columnStyle}>
      <Heading title={t('Is this a refund?')} transaction={refund} />
      {options.length === 0 ? (
        <p style={hintStyle}>
          <Trans>
            No purchase found for this amount. Select the purchase, choose
            Refund and mark it as due; then link this to it.
          </Trans>
        </p>
      ) : (
        <Section title={t('Pick the purchase it pays back')}>
          {options.map(option => (
            <TransactionRow
              key={option.purchase.id}
              transaction={option.purchase}
              badge={option.isTracked ? 'due' : undefined}
              detail={
                option.isTracked && option.left !== -option.purchase.amount
                  ? t('{{amount}} to come', {
                      amount: format(option.left, 'financial'),
                    })
                  : undefined
              }
              action={
                <SmallButton
                  isPrimary
                  isDisabled={isBusy}
                  onPress={() =>
                    void run(
                      () =>
                        send('guapwise/refund-link', {
                          purchaseId: option.purchase.id,
                          refundId: refund.id,
                        }),
                      true,
                    )
                  }
                >
                  <Trans>Link</Trans>
                </SmallButton>
              }
            />
          ))}
        </Section>
      )}
      {options.length > 0 && (
        <p style={hintStyle}>
          <Trans>
            Linking puts it in the purchase's category, so the money goes back
            where it was spent.
          </Trans>
        </p>
      )}
    </div>
  );
}

/**
 * The Budget's side-pane card: every refund still to come, with a dot on
 * those GuapWise has found the money for. Hidden when there's none, except
 * to offer bringing refunds over from tags.
 */
export function RefundsCard() {
  const { t } = useTranslation();
  const format = useFormat();
  const [list, setList] = useState<RefundList | null>(null);
  const [version, setVersion] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const triggerRef = useRef<HTMLElement | null>(null);

  const isPopoverOpen = openId !== null;
  useEffect(() => {
    // While a refund's pop-up is open the list stays as it is, so the row it
    // points at doesn't vanish once linked; it catches up on closing.
    if (isPopoverOpen) {
      return;
    }
    let isCurrent = true;
    void send('guapwise/refunds-list').then(
      result => isCurrent && setList(result),
    );
    return () => {
      isCurrent = false;
    };
  }, [version, isPopoverOpen]);
  useReloadOnChange(setVersion);

  if (!list) {
    return null;
  }
  if (list.open.length === 0) {
    // Only when some tags look like they were used for refunds.
    return !list.hasRecords && list.suggestedTags ? (
      <Card title={t('Refunds')} icon={<RefundIcon />}>
        <FromTags
          // A fresh guess (e.g. once an import has finished) resets the form.
          key={JSON.stringify(list.suggestedTags)}
          tags={list.tags}
          suggested={list.suggestedTags}
          onDone={() => setVersion(v => v + 1)}
        />
      </Card>
    ) : null;
  }

  const total = list.open.reduce((sum, status) => sum + status.left, 0);
  const found = list.open.filter(status => status.candidates.length > 0);

  return (
    <Card
      title={t('Refunds on the way')}
      icon={<RefundIcon />}
      action={
        <span
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: gw.lilac,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <PrivacyFilter>{format(total, 'financial')}</PrivacyFilter>
        </span>
      }
    >
      {found.length > 0 && (
        <span style={{ fontSize: 13, color: gw.green }}>
          {t('{{count}} found: check and link', { count: found.length })}
        </span>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {list.open.map(status => (
          <button
            key={status.purchase.id}
            type="button"
            ref={element => {
              if (element) rowRefs.current.set(status.purchase.id, element);
              else rowRefs.current.delete(status.purchase.id);
            }}
            onClick={() => {
              triggerRef.current =
                rowRefs.current.get(status.purchase.id) ?? null;
              setOpenId(status.purchase.id);
            }}
            className={rowButtonClass}
          >
            <span
              style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}
            >
              <span style={ellipsisStyle}>
                {status.candidates.length > 0 && (
                  <span
                    aria-label={t('Refund found')}
                    title={t('Refund found')}
                    style={{
                      display: 'inline-block',
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      background: gw.green,
                      marginRight: 6,
                      verticalAlign: 'middle',
                    }}
                  />
                )}
                {status.purchase.payeeName ?? t('No payee')}
              </span>
              <span style={{ fontSize: 12, color: gw.muted }}>
                {status.daysWaiting === 0
                  ? t('Today')
                  : status.daysWaiting === 1
                    ? t('Yesterday')
                    : t('{{number}} days ago', { number: status.daysWaiting })}
              </span>
            </span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              <PrivacyFilter>{format(status.left, 'financial')}</PrivacyFilter>
            </span>
          </button>
        ))}
      </div>
      {openId && (
        <RefundPopover
          triggerRef={triggerRef}
          transactionId={openId}
          isOpen
          placement="left"
          onOpenChange={isOpen => {
            if (!isOpen) setOpenId(null);
          }}
        />
      )}
    </Card>
  );
}

/** Brings refunds over from tags, e.g. flags from another budgeting app. */
function FromTags({
  tags,
  suggested,
  onDone,
}: {
  tags: RefundList['tags'];
  suggested: RefundList['suggestedTags'];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const dueTags = tags.filter(tag => tag.outflows > 0);
  const doneTags = tags.filter(tag => tag.inflows > 0);
  const [dueTag, setDueTag] = useState(
    suggested?.dueTag ?? dueTags[0]?.tag ?? '',
  );
  const [doneTag, setDoneTag] = useState(suggested?.doneTag ?? '');
  const [isBusy, setIsBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  if (dueTags.length === 0) {
    return null;
  }

  return (
    <form
      style={columnStyle}
      onSubmit={event => {
        event.preventDefault();
        setIsBusy(true);
        void send('guapwise/refunds-from-tags', {
          dueTag,
          doneTag: doneTag || null,
        })
          .then(({ purchases, linked }) => {
            setResult(
              t(
                '{{purchases}} purchases brought over, {{linked}} refunds linked.',
                {
                  purchases,
                  linked,
                },
              ),
            );
            onDone();
          })
          .finally(() => setIsBusy(false));
      }}
    >
      <p style={{ ...hintStyle, color: gw.text }}>
        <Trans>
          Used tags or flags to keep track of refunds? Bring them over, and
          GuapWise keeps track from now on.
        </Trans>
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Field label={t('Purchases tagged')}>
          <select
            className={inputClass}
            value={dueTag}
            onChange={event => setDueTag(event.target.value)}
          >
            {dueTags.map(tag => (
              <option key={tag.tag} value={tag.tag}>
                #{tag.tag} ({tag.outflows})
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Refunds tagged')}>
          <select
            className={inputClass}
            value={doneTag}
            onChange={event => setDoneTag(event.target.value)}
          >
            <option value="">
              {/* oxlint-disable-next-line actual/prefer-trans-over-t -- an option takes plain text */}
              {t('None')}
            </option>
            {doneTags.map(tag => (
              <option key={tag.tag} value={tag.tag}>
                #{tag.tag} ({tag.inflows})
              </option>
            ))}
          </select>
        </Field>
      </div>
      {result && (
        <span style={{ fontSize: 13, color: gw.green }}>{result}</span>
      )}
      <EditorButton type="submit" isPrimary isDisabled={isBusy || !dueTag}>
        <Trans>Bring over</Trans>
      </EditorButton>
    </form>
  );
}

function Heading({
  title,
  transaction,
}: {
  title: string;
  transaction: RefundTransaction;
}) {
  const format = useFormat();
  const { data: accounts = [] } = useAccounts();
  const account = accounts.find(a => a.id === transaction.account);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{title}</h3>
      <span style={{ fontSize: 13, color: gw.muted }}>
        {[
          transaction.payeeName,
          monthUtils.format(transaction.date, 'd MMM yyyy'),
          account?.name,
        ]
          .filter(Boolean)
          .join(' · ')}
        {' · '}
        <PrivacyFilter>{format(transaction.amount, 'financial')}</PrivacyFilter>
      </span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: gw.muted,
          textTransform: 'uppercase',
          letterSpacing: 0.4,
        }}
      >
        {title}
      </span>
      {children}
    </div>
  );
}

function TransactionRow({
  transaction,
  action,
  badge,
  detail,
  onPress,
}: {
  transaction: RefundTransaction;
  action?: ReactNode;
  badge?: RefundMark;
  detail?: string;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: accounts = [] } = useAccounts();
  const account = accounts.find(a => a.id === transaction.account);
  const name = (
    <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <span style={ellipsisStyle}>
        {badge && (
          <span
            style={{
              color: MARK_COLOURS[badge].color,
              fontSize: 12,
              fontWeight: 600,
              marginRight: 6,
            }}
          >
            <Trans>Refund due</Trans>
          </span>
        )}
        {transaction.payeeName ?? t('No payee')}
      </span>
      <span style={{ fontSize: 12, color: gw.muted, ...ellipsisStyle }}>
        {[monthUtils.format(transaction.date, 'd MMM'), account?.name, detail]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </span>
  );
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 10px',
        borderRadius: 10,
        background: gw.surfaceRaised,
      }}
    >
      {onPress ? (
        <button
          type="button"
          onClick={onPress}
          className={css({
            flex: 1,
            minWidth: 0,
            padding: 0,
            border: 0,
            background: 'transparent',
            color: gw.text,
            font: 'inherit',
            textAlign: 'left',
            cursor: 'pointer',
            '&:hover span:first-child': { textDecoration: 'underline' },
          })}
        >
          {name}
        </button>
      ) : (
        <span style={{ flex: 1, minWidth: 0 }}>{name}</span>
      )}
      <span
        style={{
          fontSize: 14,
          fontVariantNumeric: 'tabular-nums',
          color: transaction.amount > 0 ? gw.green : gw.text,
        }}
      >
        <PrivacyFilter>{format(transaction.amount, 'financial')}</PrivacyFilter>
      </span>
      {action}
    </div>
  );
}

function SmallButton({
  children,
  isPrimary,
  isDisabled,
  onPress,
}: {
  children: ReactNode;
  isPrimary?: boolean;
  isDisabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={onPress}
      className={css({
        minHeight: 28,
        padding: '0 10px',
        borderRadius: 8,
        border: isPrimary ? 0 : `1px solid ${gw.line}`,
        background: isPrimary ? gw.gold : 'transparent',
        color: isPrimary ? gw.onGold : gw.lilac,
        font: 'inherit',
        fontSize: 13,
        fontWeight: 600,
        cursor: 'pointer',
        flexShrink: 0,
        '&:hover:not(:disabled)': {
          background: isPrimary ? gw.goldHover : gw.tile,
        },
        '&:disabled': { opacity: 0.5, cursor: 'default' },
      })}
    >
      {children}
    </button>
  );
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div
      style={{
        height: 6,
        borderRadius: 3,
        background: gw.zero,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`,
          height: '100%',
          borderRadius: 3,
          background: gw.green,
        }}
      />
    </div>
  );
}

export function RefundIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M6 3 2.5 6.5 6 10M3 6.5h6.5a4 4 0 0 1 0 8H7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const columnStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
};

const splitLineStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
  fontSize: 13,
  color: gw.muted,
  marginTop: -4,
};

const hintStyle: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.45,
  color: gw.muted,
};

const ellipsisStyle: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const rowButtonClass = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '7px 10px',
  margin: '0 -10px',
  borderRadius: 10,
  border: 0,
  background: 'transparent',
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover': { background: gw.rowHover },
});
