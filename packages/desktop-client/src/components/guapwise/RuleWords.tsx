import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import type {
  RuleActionEntity,
  RuleConditionEntity,
  RuleEntity,
} from '@actual-app/core/types/models';

import { Value } from '#components/rules/Value';
import { useDateFormat } from '#hooks/useDateFormat';
import { usePayeesById } from '#hooks/usePayees';
import { useSchedules } from '#hooks/useSchedules';
import { friendlyOp, groupActionsBySplitIndex, mapField } from '#util/rule';

import { gw } from './tokens';

/** A long list of shops says enough with its first ones. */
const VALUES_SHOWN = 3;

const strong = { color: gw.text, fontWeight: 600 } as const;

function One({ field, value }: { field: string; value: unknown }) {
  return <Value field={field} value={value} style={strong} />;
}

/** One value, or several with "or" before the last. */
function Several({ field, value }: { field: string; value: unknown }) {
  const { t } = useTranslation();
  if (!Array.isArray(value)) {
    return <One field={field} value={value} />;
  }
  const values: unknown[] = value;
  if (values.length === 0) {
    return <One field={field} value={null} />;
  }
  const isCut = values.length > VALUES_SHOWN + 1;
  const shown = isCut ? values.slice(0, VALUES_SHOWN) : values;
  return (
    <>
      {shown.map((each, index) => (
        <span key={String(each)}>
          {index > 0 && (index === values.length - 1 ? ` ${t('or')} ` : ', ')}
          <One field={field} value={each} />
        </span>
      ))}
      {isCut && (
        <>
          {' '}
          <Trans>or {{ number: values.length - shown.length }} more</Trans>
        </>
      )}
    </>
  );
}

function Strong({ children }: { children: ReactNode }) {
  return <span style={strong}>{children}</span>;
}

const allSchedules = q('schedules').select('*');

function BillName({ id }: { id: string }) {
  const { t } = useTranslation();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const { data: payees = {} } = usePayeesById();
  const { schedules = [], isLoading } = useSchedules({ query: allSchedules });
  const bill = schedules.find(schedule => schedule.id === id);
  if (!bill) {
    return <Strong>{isLoading ? '…' : t('(deleted)')}</Strong>;
  }
  const name = bill.name || payees[bill._payee]?.name;
  return (
    <>
      {name && <Strong>{name}</Strong>}{' '}
      <Trans>
        (next on {{ date: monthUtils.format(bill.next_date, dateFormat) }})
      </Trans>
    </>
  );
}

/** The one or two words before a value start the line. */
function upperFirst(text: string) {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

function ConditionWords({ condition }: { condition: RuleConditionEntity }) {
  const { field, op, value, options } = condition;

  if (field === 'payee' && (op === 'is' || op === 'oneOf')) {
    return (
      <Trans>
        Payee is <Several field={field} value={value} />
      </Trans>
    );
  }
  if (field === 'imported_payee' && (op === 'is' || op === 'oneOf')) {
    return (
      <Trans>
        Bank&apos;s text is <Several field={field} value={value} />
      </Trans>
    );
  }
  if (field === 'imported_payee' && op === 'contains') {
    return (
      <Trans>
        Bank&apos;s text has <Several field={field} value={value} />
      </Trans>
    );
  }
  if (
    field === 'amount' &&
    (op === 'is' || op === 'isapprox') &&
    typeof value === 'number' &&
    value !== 0 &&
    !options?.inflow &&
    !options?.outflow
  ) {
    const amount = <One field="amount" value={Math.abs(value)} />;
    if (op === 'isapprox') {
      return value < 0 ? (
        <Trans>Spent about {amount}</Trans>
      ) : (
        <Trans>Received about {amount}</Trans>
      );
    }
    return value < 0 ? (
      <Trans>Spent {amount}</Trans>
    ) : (
      <Trans>Received {amount}</Trans>
    );
  }
  if (
    field === 'date' &&
    (op === 'is' || op === 'isapprox') &&
    typeof value === 'object'
  ) {
    return <One field={field} value={value} />;
  }
  return (
    <>
      {upperFirst(mapField(field, options))} {friendlyOp(op)}{' '}
      {op !== 'onBudget' && op !== 'offBudget' && (
        <Several field={field} value={value} />
      )}
    </>
  );
}

function ActionWords({ action }: { action: RuleActionEntity }) {
  const { t } = useTranslation();
  switch (action.op) {
    case 'set': {
      const { field, value, options } = action;
      if (options?.formula || options?.template) {
        return (
          <Trans>
            {{ field: upperFirst(mapField(field)) }} from the formula{' '}
            <Strong>{options.formula ?? options.template}</Strong>
          </Trans>
        );
      }
      if (field === 'category') {
        return (
          <Trans>
            Put it in <One field={field} value={value} />
          </Trans>
        );
      }
      if (field === 'payee') {
        return (
          <Trans>
            Name it <One field={field} value={value} />
          </Trans>
        );
      }
      if (field === 'cleared') {
        return value ? (
          <Trans>Mark it as cleared</Trans>
        ) : (
          <Trans>Mark it as not cleared</Trans>
        );
      }
      return (
        <Trans>
          {{ field: upperFirst(mapField(field)) }} becomes{' '}
          <One field={field} value={value} />
        </Trans>
      );
    }
    case 'set-split-amount': {
      const { value, options } = action;
      const method = options?.method;
      if (method === 'fixed-amount') {
        return <One field="amount" value={value} />;
      }
      if (method === 'fixed-percent') {
        return <Strong>{value}%</Strong>;
      }
      if (method === 'formula') {
        return <Strong>{options?.formula}</Strong>;
      }
      return <Trans>An equal share of what is left</Trans>;
    }
    case 'link-schedule':
      return (
        <Trans>
          Count it as the bill <BillName id={action.value} />
        </Trans>
      );
    case 'prepend-notes':
    case 'append-notes':
      return (
        <>
          {upperFirst(friendlyOp(action.op))}{' '}
          <One field="notes" value={action.value} />
        </>
      );
    case 'delete-transaction':
      return <>{upperFirst(t('delete transaction'))}</>;
    default:
      return null;
  }
}

function Line({ children }: { children: ReactNode }) {
  return (
    <div style={{ color: gw.muted, overflowWrap: 'anywhere', lineHeight: 1.5 }}>
      {children}
    </div>
  );
}

/** What a payment must look like, a line for each part. */
export function RuleWhen({ rule }: { rule: RuleEntity }) {
  // Who it is with comes first, however the rule was made
  const conditions = [...rule.conditions].sort(
    (a, b) => rankOf(a.field) - rankOf(b.field),
  );
  return (
    <>
      {rule.conditionsOp === 'or' && conditions.length > 1 && (
        <Line>
          <Trans>One of these is enough:</Trans>
        </Line>
      )}
      {conditions.map((condition, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- the lines have no other name
        <Line key={index}>
          <ConditionWords condition={condition} />
        </Line>
      ))}
    </>
  );
}

function rankOf(field: string) {
  const rank = ['payee', 'imported_payee', 'amount', 'date'].indexOf(field);
  return rank < 0 ? 4 : rank;
}

/** What happens to it then. */
export function RuleThen({ rule }: { rule: RuleEntity }) {
  const splits = groupActionsBySplitIndex(rule.actions);
  if (splits.length <= 1) {
    return rule.actions.map((action, index) => (
      // oxlint-disable-next-line react/no-array-index-key -- the lines have no other name
      <Line key={index}>
        <ActionWords action={action} />
      </Line>
    ));
  }
  return splits.map((split, number) => (
    <Line key={split.id}>
      {number > 0 && (
        <>
          <Trans>Part {{ number }}:</Trans>{' '}
        </>
      )}
      {split.actions.map((action, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- the parts have no other name
        <span key={index}>
          {index > 0 && ' · '}
          <ActionWords action={action} />
        </span>
      ))}
    </Line>
  ));
}

/** Only for the few rules that are set to run before or after the rest. */
export function RuleStage({ stage }: { stage: RuleEntity['stage'] }) {
  if (stage !== 'pre' && stage !== 'post') {
    return null;
  }
  return (
    <span
      data-testid="rule-stage-badge"
      style={{
        display: 'inline-block',
        alignSelf: 'flex-start',
        padding: '1px 8px',
        borderRadius: 999,
        background: gw.tile,
        color: gw.muted,
        fontSize: 12,
      }}
    >
      {stage === 'pre' ? <Trans>Runs first</Trans> : <Trans>Runs last</Trans>}
    </span>
  );
}
