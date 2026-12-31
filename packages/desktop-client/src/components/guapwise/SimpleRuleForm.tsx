import { useEffect, useId, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { SvgDelete } from '@actual-app/components/icons/v0';
import { tokens } from '@actual-app/components/tokens';
import { send } from '@actual-app/core/platform/client/connection';
import type {
  RulePayments,
  RuleReach,
} from '@actual-app/core/server/rules/guapwise-rule-payments';
import {
  findRivalRules,
  fromSimpleRule,
  isSimpleRuleComplete,
  takeOverRivals,
} from '@actual-app/core/shared/guapwise-simple-rules';
import type { SimpleRule } from '@actual-app/core/shared/guapwise-simple-rules';
import * as monthUtils from '@actual-app/core/shared/months';
import type { NewRuleEntity, RuleEntity } from '@actual-app/core/types/models';
import type { TransObjectLiteral } from '@actual-app/core/types/util';
import { css } from '@emotion/css';

import { FinancialText } from '#components/FinancialText';
import { Segments } from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import { GenericInput } from '#components/util/GenericInput';
import { useCategories } from '#hooks/useCategories';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { usePayees } from '#hooks/usePayees';
import { useUndo } from '#hooks/useUndo';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';
import { disableUndo, enableUndo } from '#undo';

/** What a payment offers for the parts of a rule that aren't filled in yet. */
export type RuleHints = {
  /** A piece of the bank's text. */
  text?: string;
  /** Signed, in cents. */
  amount?: number;
};

type SimpleRuleFormProps = {
  /** What is saved, or a new rule. Keeps what this form doesn't show. */
  base: RuleEntity | NewRuleEntity;
  initial: SimpleRule;
  hints?: RuleHints;
  onSave?: (rule: RuleEntity) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  /** On a phone: in a sheet that fits around it, not a page of its own. */
  isSheet?: boolean;
  /** Continues in the full editor with what is filled in here. */
  onMoreOptions: (rule: RuleEntity | NewRuleEntity) => void;
};

const NO_PAYMENTS: RulePayments = {
  total: 0,
  different: 0,
  empty: 0,
  misnamed: 0,
  latest: [],
};

/**
 * The everyday rule on one small screen: who the payment is with, and the
 * category it gets.
 */
export function SimpleRuleForm({
  base,
  initial,
  hints,
  onSave,
  onCancel,
  onDelete,
  isSheet = false,
  onMoreOptions,
}: SimpleRuleFormProps) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const format = useFormat();
  const dispatch = useDispatch();
  const { undo } = useUndo();
  const { data: payeeList = [] } = usePayees();
  const { data: { list: categories } = { list: [] } } = useCategories();

  const ownId = 'id' in base ? base.id : undefined;
  const [by, setBy] = useState(initial.when.by);
  const [payees, setPayees] = useState(
    initial.when.by === 'payee' ? initial.when.payees : [],
  );
  const [texts, setTexts] = useState(
    initial.when.by === 'text' && initial.when.texts.length > 0
      ? initial.when.texts
      : [''],
  );
  const hasManyPayees =
    initial.when.by === 'payee' && initial.when.payees.length > 1;
  const isWhole = initial.when.by === 'text' && initial.when.isWhole;

  const startAmount = initial.amount?.value ?? hints?.amount ?? 0;
  const [hasAmount, setHasAmount] = useState(initial.amount != null);
  const [amountText, setAmountText] = useState(
    startAmount === 0 ? '' : format.forEdit(Math.abs(startAmount)),
  );
  const [isIncome, setIsIncome] = useState(startAmount > 0);
  const [isAbout, setIsAbout] = useState(initial.amount?.isAbout ?? false);

  const [category, setCategory] = useState(initial.category);
  const [name, setName] = useState(initial.payee);
  const [reach, setReach] = useState<RuleReach>('new');
  const [rules, setRules] = useState<RuleEntity[]>([]);
  const [found, setFound] = useState<{ key: string } & RulePayments>({
    key: '',
    ...NO_PAYMENTS,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const typedAmount = Math.abs(format.fromEdit(amountText, 0) ?? 0);
  const simple: SimpleRule = {
    when:
      by === 'payee'
        ? { by, payees }
        : { by, texts: texts.map(text => text.trim()), isWhole },
    amount: hasAmount
      ? { value: isIncome ? typedAmount : -typedAmount, isAbout }
      : null,
    category,
    payee: by === 'text' ? name : null,
  };
  const isComplete = isSimpleRuleComplete(simple);
  const rivals = findRivalRules(simple, ownId, rules);
  // The same rule once more: nothing to replace, so nothing to warn about
  const isDouble = rivals.some(
    ({ rule: other }) =>
      other.category === simple.category && other.payee === simple.payee,
  );
  const rule = fromSimpleRule(takeOverRivals(simple, rivals), base);
  const ruleKey = isComplete ? JSON.stringify(rule) : '';
  const payments = found.key === ruleKey ? found : NO_PAYMENTS;
  const isLooking = isComplete && found.key !== ruleKey;

  useEffect(() => {
    // Undo would change things behind the open form
    disableUndo();
    void send('rules-get').then(setRules);
    return () => enableUndo();
  }, []);

  useEffect(() => {
    if (!ruleKey) {
      return;
    }
    let isStale = false;
    const timer = setTimeout(async () => {
      const result = await send('guapwise/rule-payments', {
        rule: JSON.parse(ruleKey),
      });
      if (!isStale) {
        setFound({ key: ruleKey, ...result });
      }
    }, 250);
    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [ruleKey]);

  function switchTo(next: SimpleRule['when']['by']) {
    setBy(next);
    if (next === 'text' && texts.every(text => !text) && hints?.text) {
      setTexts([hints.text]);
    }
  }

  // A choice that is no longer on offer counts as "leave them"
  const canFill = payments.empty > 0;
  const canChangeAll =
    payments.different > payments.empty || payments.misnamed > 0;
  const chosenReach =
    (reach === 'empty' && canFill) || (reach === 'all' && canChangeAll)
      ? reach
      : 'new';

  async function save() {
    if (!isComplete || isSaving) {
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      // A new rule takes the place of the one it replaces
      const [first] = rivals;
      const result = await send('guapwise/rule-save', {
        rule: ownId || !first ? rule : { ...rule, id: first.id },
        replaces: rivals.map(({ id }) => id),
        reach: chosenReach,
      });
      if ('error' in result) {
        setError(t("This rule can't be saved yet. Check what is filled in."));
        return;
      }
      if (isNarrowWidth || result.changed > 0) {
        dispatch(
          addNotification({
            notification: {
              type: 'message',
              timeout: 10000,
              message:
                result.changed > 0
                  ? t('Rule saved. Payments changed: {{count}}.', {
                      count: result.changed,
                    })
                  : t('Rule saved.'),
              button: { title: t('Undo'), action: undo },
            },
          }),
        );
      }
      onSave?.(result.rule);
    } finally {
      setIsSaving(false);
    }
  }

  const nameOfPayee = (id: string | null | undefined) =>
    payeeList.find(payee => payee.id === id)?.name;
  const nameOfCategory = (id: string | null | undefined) =>
    categories.find(each => each.id === id)?.name;

  return (
    <div
      data-testid="simple-rule-form"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        // Room below, so that a message at the bottom never covers Save
        padding: !isNarrowWidth
          ? '6px 2px 0'
          : isSheet
            ? '8px 16px 24px'
            : '16px 16px 110px',
        color: gw.text,
        fontSize: 14,
      }}
    >
      <Section title={t('When a payment comes in')}>
        {isNarrowWidth ? (
          <div style={{ display: 'flex' }}>
            <Segments
              label={t('What to look at')}
              options={[
                ['payee', t('The payee is')],
                [
                  'text',
                  isWhole ? t("The bank's text is") : t("The bank's text has"),
                ],
              ]}
              value={by}
              onChange={switchTo}
            />
          </div>
        ) : (
          <div
            role="radiogroup"
            aria-label={t('What to look at')}
            style={{
              display: 'flex',
              padding: 3,
              borderRadius: 999,
              background: gw.surfaceRaised,
              border: `1px solid ${gw.line}`,
            }}
          >
            <Toggle isOn={by === 'payee'} onPress={() => switchTo('payee')}>
              <Trans>The payee is</Trans>
            </Toggle>
            <Toggle isOn={by === 'text'} onPress={() => switchTo('text')}>
              {isWhole ? (
                <Trans>The bank's text is</Trans>
              ) : (
                <Trans>The bank's text has</Trans>
              )}
            </Toggle>
          </div>
        )}

        {by === 'payee' ? (
          <div
            data-testid="rule-payee"
            className={hasManyPayees ? undefined : fieldClass}
          >
            {hasManyPayees ? (
              <GenericInput
                type="id"
                field="payee"
                multi
                value={payees}
                onChange={setPayees}
              />
            ) : (
              <GenericInput
                key={isNarrowWidth ? payees[0] : undefined}
                type="id"
                field="payee"
                placeholder={t('Choose a payee')}
                value={payees[0] ?? ''}
                onChange={(id: string) => setPayees(id ? [id] : [])}
              />
            )}
          </div>
        ) : (
          <>
            {texts.map((text, index) => (
              // oxlint-disable-next-line react/no-array-index-key -- the lines have no other name
              <div key={index} style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={text}
                  aria-label={t('Bank text')}
                  placeholder={t('For example MONOPRIX')}
                  autoComplete="off"
                  onChange={event =>
                    setTexts(
                      texts.map((each, i) =>
                        i === index ? event.target.value : each,
                      ),
                    )
                  }
                  className={inputClass}
                />
                {texts.length > 1 && (
                  <Button
                    variant="bare"
                    aria-label={t('Remove this text')}
                    onPress={() =>
                      setTexts(texts.filter((_, i) => i !== index))
                    }
                    style={{ minWidth: 40, color: gw.muted }}
                  >
                    <SvgDelete width={10} height={10} />
                  </Button>
                )}
              </div>
            ))}
            {isWhole ? (
              <LinkButton onPress={() => setTexts([...texts, ''])}>
                <Trans>Add another text</Trans>
              </LinkButton>
            ) : (
              <Hint>
                <Trans>
                  The name as your bank writes it. A part of it is enough, and
                  capitals don't matter.
                </Trans>
              </Hint>
            )}
          </>
        )}

        {hasAmount ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <select
              aria-label={t('Money out or in')}
              value={isIncome ? 'in' : 'out'}
              onChange={event => setIsIncome(event.target.value === 'in')}
              className={inputClass}
              style={{ flex: 1, minWidth: 0 }}
            >
              <option value="out">
                <Trans>Spent</Trans>
              </option>
              <option value="in">
                <Trans>Received</Trans>
              </option>
            </select>
            <select
              aria-label={t('How close')}
              value={isAbout ? 'about' : 'exactly'}
              onChange={event => setIsAbout(event.target.value === 'about')}
              className={inputClass}
              style={{ flex: 1, minWidth: 0 }}
            >
              <option value="exactly">{t('exactly')}</option>
              <option value="about">{t('about')}</option>
            </select>
            <input
              type="text"
              inputMode="decimal"
              aria-label={t('Amount')}
              placeholder={format.forEdit(0)}
              value={amountText}
              onChange={event => setAmountText(event.target.value)}
              className={inputClass}
              style={{
                flex: 1,
                minWidth: 0,
                textAlign: 'right',
                fontVariantNumeric: 'tabular-nums',
              }}
            />
            <Button
              variant="bare"
              aria-label={t('Any amount')}
              onPress={() => setHasAmount(false)}
              style={{ minWidth: 40, minHeight: 40, color: gw.muted }}
            >
              <SvgDelete width={10} height={10} />
            </Button>
          </div>
        ) : (
          <LinkButton onPress={() => setHasAmount(true)}>
            <Trans>Only for one amount</Trans>
          </LinkButton>
        )}
      </Section>

      <Section title={t('Do this')}>
        <Labelled label={t('Put it in the category')}>
          <div data-testid="rule-category" className={fieldClass}>
            <GenericInput
              // On a phone the choice is made in a sheet, so the field starts
              // over to show it
              key={isNarrowWidth ? category : undefined}
              type="id"
              field="category"
              placeholder={t('Choose a category')}
              value={category ?? ''}
              onChange={(id: string) => setCategory(id || null)}
            />
          </div>
        </Labelled>
        {by === 'text' && (
          <Labelled label={t('Show this payee name (if you like)')}>
            <div style={{ display: 'flex', gap: 8 }}>
              <div
                data-testid="rule-name"
                className={fieldClass}
                style={{ flex: 1, minWidth: 0 }}
              >
                <GenericInput
                  // An emptied field starts over, so its old text goes too
                  key={name == null ? 'empty' : isNarrowWidth ? name : 'named'}
                  type="id"
                  field="payee"
                  placeholder={t('Keep the name as it is')}
                  value={name ?? ''}
                  onChange={(id: string) => setName(id || null)}
                />
              </div>
              {name != null && (
                <Button
                  variant="bare"
                  aria-label={t('Keep the name as it is')}
                  onPress={() => setName(null)}
                  style={{ minWidth: 40, color: gw.muted }}
                >
                  <SvgDelete width={10} height={10} />
                </Button>
              )}
            </div>
          </Labelled>
        )}
      </Section>

      {rivals.length > 0 && (
        <div
          role="status"
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: gw.lilacSoft,
            lineHeight: 1.45,
          }}
        >
          {isDouble ? (
            <Trans>You already have this rule.</Trans>
          ) : rivals[0].rule.category != null &&
            nameOfCategory(rivals[0].rule.category) ? (
            <Trans>
              You already have a rule for this, with the category{' '}
              <strong>
                {
                  {
                    category: nameOfCategory(rivals[0].rule.category),
                  } as TransObjectLiteral
                }
              </strong>
              . Saving replaces it.
            </Trans>
          ) : (
            <Trans>You already have a rule for this. Saving replaces it.</Trans>
          )}
        </div>
      )}

      {isComplete && (
        <Section title={t('Payments you already have')}>
          {isLooking ? (
            <Hint>
              <Trans>Looking…</Trans>
            </Hint>
          ) : payments.total === 0 ? (
            <Hint>
              <Trans>None of them fit. The rule waits for the next one.</Trans>
            </Hint>
          ) : (
            <>
              <PaymentList
                payments={payments}
                nameOfPayee={nameOfPayee}
                nameOfCategory={nameOfCategory}
              />
              {!canFill && !canChangeAll ? (
                <Hint>
                  <Trans>They already look like this.</Trans>
                </Hint>
              ) : (
                <div
                  role="radiogroup"
                  aria-label={t('Payments you already have')}
                  style={{ display: 'flex', flexDirection: 'column' }}
                >
                  <Choice
                    isOn={chosenReach === 'new'}
                    onPick={() => setReach('new')}
                  >
                    <Trans>Leave them as they are</Trans>
                  </Choice>
                  {canFill && (
                    <Choice
                      isOn={chosenReach === 'empty'}
                      onPick={() => setReach('empty')}
                    >
                      <Trans>
                        Fill in those without a category (
                        {{ number: payments.empty }})
                      </Trans>
                    </Choice>
                  )}
                  {canChangeAll && (
                    <Choice
                      isOn={chosenReach === 'all'}
                      onPick={() => setReach('all')}
                    >
                      <Trans>
                        Change all that are different (
                        {{ number: payments.different }})
                      </Trans>
                    </Choice>
                  )}
                </div>
              )}
            </>
          )}
        </Section>
      )}

      {error && (
        <div role="alert" style={{ color: gw.red }}>
          {error}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <LinkButton onPress={() => onMoreOptions(fromSimpleRule(simple, base))}>
          <Trans>More options</Trans>
        </LinkButton>
        {onDelete && (
          <LinkButton color={gw.red} onPress={onDelete}>
            <Trans>Delete</Trans>
          </LinkButton>
        )}
        <div style={{ flex: 1 }} />
        <div
          style={{
            display: 'flex',
            gap: 10,
            ...(isNarrowWidth && { flexBasis: '100%' }),
          }}
        >
          <Button onPress={onCancel} style={buttonStyle(isNarrowWidth)}>
            <Trans>Cancel</Trans>
          </Button>
          <Button
            variant="primary"
            isDisabled={!isComplete || isSaving}
            onPress={() => void save()}
            style={buttonStyle(isNarrowWidth)}
          >
            <Trans>Save</Trans>
          </Button>
        </div>
      </div>
    </div>
  );
}

function PaymentList({
  payments,
  nameOfPayee,
  nameOfCategory,
}: {
  payments: RulePayments;
  nameOfPayee: (id: string | null | undefined) => string | undefined;
  nameOfCategory: (id: string | null | undefined) => string | undefined;
}) {
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const more = payments.total - payments.latest.length;

  return (
    <div
      style={{
        borderRadius: 14,
        border: `1px solid ${gw.line}`,
        background: gw.surfaceRaised,
        overflow: 'hidden',
      }}
    >
      {payments.latest.map(payment => (
        <div
          key={payment.id}
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 10,
            padding: '7px 12px',
            borderBottom: `1px solid ${gw.line}`,
            fontSize: 13,
          }}
        >
          <span
            style={{
              color: gw.muted,
              whiteSpace: 'nowrap',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {monthUtils.format(payment.date, dateFormat)}
          </span>
          <span className={cutClass} style={{ flex: 1 }}>
            {nameOfPayee(payment.payee)}
          </span>
          <span
            className={cutClass}
            style={{ flex: 1, color: gw.muted, textAlign: 'right' }}
          >
            {nameOfCategory(payment.category) ?? <Trans>No category</Trans>}
          </span>
          <FinancialText style={{ whiteSpace: 'nowrap' }}>
            {format(payment.amount, 'financial')}
          </FinancialText>
        </div>
      ))}
      <div style={{ padding: '7px 12px', fontSize: 13, color: gw.muted }}>
        {more > 0 ? (
          <Trans>
            Fits {{ total: payments.total }} payments. These are the latest.
          </Trans>
        ) : (
          <Trans>These are all of them.</Trans>
        )}
      </div>
    </div>
  );
}

const PHONE = `@media (max-width: ${tokens.breakpoint_small})`;

const cutClass = css({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

const inputClass = css({
  width: '100%',
  boxSizing: 'border-box',
  minHeight: 40,
  padding: '8px 12px',
  borderRadius: 10,
  border: `1px solid ${gw.line}`,
  background: gw.surfaceRaised,
  color: gw.text,
  font: 'inherit',
  // 16 keeps an iPhone from zooming in on the field
  fontSize: 16,
  colorScheme: 'dark',
  '&::placeholder': { color: gw.muted },
  [PHONE]: { minHeight: 48, borderRadius: 14, borderColor: 'transparent' },
});

/** The app's own pickers, as tall and round as the other fields here. */
const fieldClass = css({
  display: 'flex',
  flexDirection: 'column',
  '& input': {
    minHeight: 40,
    padding: '8px 12px',
    borderRadius: 10,
    border: `1px solid ${gw.line}`,
    background: gw.surfaceRaised,
    fontSize: 16,
    [PHONE]: { minHeight: 48, borderRadius: 14, borderColor: 'transparent' },
  },
});

function buttonStyle(isNarrowWidth: boolean): CSSProperties {
  return isNarrowWidth
    ? { minHeight: 50, flex: 1, borderRadius: 16, fontSize: 16 }
    : { minHeight: 34, padding: '0 18px' };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <h3 id={id} style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <span style={{ fontSize: 13, color: gw.muted }}>{label}</span>
      {children}
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <div style={{ fontSize: 13, lineHeight: 1.45, color: gw.muted }}>
      {children}
    </div>
  );
}

function Toggle({
  isOn,
  onPress,
  children,
}: {
  isOn: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isOn}
      onClick={onPress}
      style={{
        flex: 1,
        minHeight: 34,
        padding: '0 12px',
        borderRadius: 999,
        border: 0,
        background: isOn ? gw.gold : 'transparent',
        color: isOn ? gw.onGold : gw.muted,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

function Choice({
  isOn,
  onPick,
  children,
}: {
  isOn: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  const name = useId();
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minHeight: 34,
        cursor: 'pointer',
      }}
    >
      <input
        type="radio"
        name={name}
        checked={isOn}
        onChange={onPick}
        style={{ accentColor: gw.gold, width: 16, height: 16, margin: 0 }}
      />
      <span>{children}</span>
    </label>
  );
}

function LinkButton({
  color = gw.lilac,
  onPress,
  children,
}: {
  color?: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={css({
        alignSelf: 'flex-start',
        minHeight: 32,
        padding: 0,
        border: 0,
        background: 'transparent',
        color,
        font: 'inherit',
        fontSize: 14,
        cursor: 'pointer',
        '&:hover': { textDecoration: 'underline' },
      })}
    >
      {children}
    </button>
  );
}
