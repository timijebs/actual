import { useState } from 'react';
import type { RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type { TransactionEntity } from '@actual-app/core/types/models';

import { PrivacyFilter } from '#components/PrivacyFilter';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { usePayeesById } from '#hooks/usePayees';

import { errorText } from './errorText';
import { GwPopover } from './GwPopover';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';

/** A purchase you can split: one plain outflow, not a transfer or split. */
export function canSplitOffOwed(transaction: TransactionEntity | undefined) {
  return (
    !!transaction &&
    transaction.amount < 0 &&
    !transaction.transfer_id &&
    !transaction.is_parent &&
    !transaction.is_child
  );
}

/** My share when `total` is split evenly between `people`, in cents. */
export function evenShare(total: number, people: number) {
  return people >= 1 ? Math.round(total / people) : total;
}

/**
 * "Split off what others owe": you paid for everyone (a group dinner, 120),
 * your share is 30 and friends owe 90. Their part becomes a refund due, so
 * when they pay you back it lands in the same category and evens it out.
 */
export function SplitOwedPopover({
  triggerRef,
  transaction,
  isOpen,
  onOpenChange,
  onDone,
}: {
  triggerRef: RefObject<HTMLElement | null>;
  transaction: TransactionEntity;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onDone?: () => void;
}) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="top"
      width={380}
      style={{ padding: 18 }}
    >
      {isOpen && (
        <SplitOwedForm
          transaction={transaction}
          onClose={() => onOpenChange(false)}
          onDone={() => {
            onDone?.();
            onOpenChange(false);
          }}
        />
      )}
    </GwPopover>
  );
}

function SplitOwedForm({
  transaction,
  onClose,
  onDone,
}: {
  transaction: TransactionEntity;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: payees } = usePayeesById();
  const { data: categories } = useCategories();
  const total = -transaction.amount;
  const [people, setPeople] = useState('');
  const [mine, setMine] = useState('');
  const [owed, setOwed] = useState('');
  const [who, setWho] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const owedCents = format.fromEdit(owed, 0) ?? 0;
  const isValid = owedCents > 0 && owedCents <= total;
  const category = categories?.list.find(c => c.id === transaction.category);
  const payeeName = transaction.payee
    ? payees?.[transaction.payee]?.name
    : null;

  // Each field fills the other, so the two parts always add up to the total.
  const fromMine = (text: string) => {
    setMine(text);
    const cents = format.fromEdit(text, 0) ?? 0;
    setOwed(format.forEdit(Math.max(0, total - cents)));
  };
  const fromOwed = (text: string) => {
    setOwed(text);
    const cents = format.fromEdit(text, 0) ?? 0;
    setMine(format.forEdit(Math.max(0, total - cents)));
  };
  const fromPeople = (text: string) => {
    setPeople(text);
    const count = Number.parseInt(text, 10);
    if (count >= 2) fromMine(format.forEdit(evenShare(total, count)));
  };

  const split = async () => {
    setIsBusy(true);
    setError(null);
    try {
      await send('guapwise/split-off-owed', {
        transactionId: transaction.id,
        owed: owedCents,
        who: who.trim() || null,
      });
      onDone();
    } catch (e) {
      setError(errorText(e, t('Something went wrong')));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        if (isValid && !isBusy) void split();
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
          <Trans>Split off what others owe</Trans>
        </h3>
        <span style={{ fontSize: 13, color: gw.muted }}>
          {[payeeName, monthUtils.format(transaction.date, 'd MMM yyyy')]
            .filter(Boolean)
            .join(' · ')}
          {' · '}
          <PrivacyFilter>
            {format(transaction.amount, 'financial')}
          </PrivacyFilter>
        </span>
      </div>
      <Field label={t('Split evenly between (people, you included)')}>
        <input
          className={inputClass}
          inputMode="numeric"
          placeholder={t('e.g. 4')}
          value={people}
          onChange={event => fromPeople(event.target.value)}
        />
      </Field>
      <div style={{ display: 'flex', gap: 10 }}>
        <Field label={t('My part')}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={mine}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this pop-up
            autoFocus
            onChange={event => fromMine(event.target.value)}
            onFocus={event => event.target.select()}
          />
        </Field>
        <Field label={t('Others owe me')}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={owed}
            onChange={event => fromOwed(event.target.value)}
            onFocus={event => event.target.select()}
          />
        </Field>
      </div>
      <Field label={t('Who owes it (optional)')}>
        <input
          className={inputClass}
          placeholder={t('e.g. Sam and Alex')}
          value={who}
          onChange={event => setWho(event.target.value)}
        />
      </Field>
      <p style={{ margin: 0, fontSize: 13, color: gw.muted }}>
        {category ? (
          <Trans>
            Both parts stay in {{ category: category.name }}. Their part is
            marked Refund due: when they pay you back, GuapWise finds the money
            and puts it back there.
          </Trans>
        ) : (
          <Trans>
            Their part is marked Refund due: when they pay you back, GuapWise
            finds the money and puts it back in the same category.
          </Trans>
        )}
      </p>
      {owed !== '' && !isValid && (
        <p style={{ margin: 0, fontSize: 13, color: gw.red }}>
          <PrivacyFilter>
            {t('What others owe must be more than 0 and at most {{total}}.', {
              total: format(total, 'financial'),
            })}
          </PrivacyFilter>
        </p>
      )}
      {error && (
        <p style={{ margin: 0, fontSize: 13, color: gw.red }}>{error}</p>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onClose}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton type="submit" isPrimary isDisabled={!isValid || isBusy}>
          <Trans>Split</Trans>
        </EditorButton>
      </div>
    </form>
  );
}
