import { useState } from 'react';
import type { CSSProperties } from 'react';

import { toSimpleRule } from '@actual-app/core/shared/guapwise-simple-rules';
import type { NewRuleEntity, RuleEntity } from '@actual-app/core/types/models';

import { RuleEditor } from '#components/rules/RuleEditor';

import { SimpleRuleForm } from './SimpleRuleForm';
import type { RuleHints } from './SimpleRuleForm';

type RuleFormProps = {
  rule: RuleEntity | NewRuleEntity;
  hints?: RuleHints;
  onSave?: (rule: RuleEntity, info: { isPlain: boolean }) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  isSheet?: boolean;
  /** For the full editor, which fills a large window. */
  fullStyle?: CSSProperties;
};

/**
 * A rule opens in the plain form when nothing would be lost there, and in the
 * full editor otherwise. One leads to the other, with what is filled in.
 */
export function RuleForm({
  rule,
  hints,
  onSave,
  onCancel,
  onDelete,
  isSheet,
  fullStyle,
}: RuleFormProps) {
  const [draft, setDraft] = useState(rule);
  const [isFull, setIsFull] = useState(false);
  const simple = isFull ? null : toSimpleRule(draft);

  if (simple) {
    return (
      <SimpleRuleForm
        base={draft}
        initial={simple}
        hints={hints}
        onSave={saved => onSave?.(saved, { isPlain: true })}
        onCancel={onCancel}
        onDelete={onDelete}
        isSheet={isSheet}
        onMoreOptions={next => {
          setDraft(next);
          setIsFull(true);
        }}
      />
    );
  }

  return (
    <RuleEditor
      rule={draft}
      onSave={saved => onSave?.(saved, { isPlain: false })}
      onCancel={onCancel}
      onDelete={onDelete}
      onUseSimple={next => {
        setDraft(next);
        setIsFull(false);
      }}
      style={fullStyle}
    />
  );
}
