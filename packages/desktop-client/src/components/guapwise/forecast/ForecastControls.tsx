import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import type { ForecastInflow } from '@actual-app/core/server/forecast/guapwise-forecast';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { GwPopover } from '#components/guapwise/GwPopover';
import { EditorButton, inputClass } from '#components/guapwise/TargetEditor';
import { gw } from '#components/guapwise/tokens';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useOnBudgetAccounts } from '#hooks/useOnBudgetAccounts';

import {
  refreshForecastStatus,
  setForecastStatus,
  useForecast,
  useForecastSwitch,
} from './forecastStore';
import {
  IncomeIdeasButton,
  IncomeIdeasSections,
  useIncomeIdeas,
} from './IncomeIdeas';

/** Reads an amount or a sum, such as "(800+100)*2", in integer cents. */
function readAmount(text: string, format: ReturnType<typeof useFormat>) {
  return Math.abs(format.fromEdit(text, 0) ?? 0);
}

/** "Until Mar 2027", with a number when that name is taken. */
function freeName(name: string, saved: SavedForecast[]) {
  const names = new Set(saved.map(forecast => forecast.name));
  let free = name;
  for (let number = 2; names.has(free); number++) {
    free = `${name} (${number})`;
  }
  return free;
}

type SavedForecast = {
  id: string;
  name: string;
  notes: string;
  savedAt: string;
};

/**
 * The forecast switch, on the Budget's header row just left of the
 * Unassigned card. Beside it, a small arrow lists saved forecasts.
 */
export function ForecastSwitch({
  shownMonth,
}: {
  /** The last month on screen, for the name of a forecast without changes. */
  shownMonth: string;
}) {
  const { t } = useTranslation();
  const { status, isSwitching } = useForecast();
  const { start, stop } = useForecastSwitch();
  const switchRef = useRef<HTMLButtonElement>(null);
  const savedRef = useRef<HTMLButtonElement>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isListOpen, setIsListOpen] = useState(false);
  const [saved, setSaved] = useState<SavedForecast[]>([]);
  const [hasDraft, setHasDraft] = useState(false);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');

  const isOn = status.active;

  useEffect(() => {
    void refreshForecastStatus();
  }, []);

  useEffect(() => {
    if (isOn) {
      return;
    }
    let isCurrent = true;
    void Promise.all([
      send('guapwise/forecast-list'),
      send('guapwise/forecast-has-draft'),
    ]).then(([list, draft]) => {
      if (isCurrent) {
        setSaved(list);
        setHasDraft(draft);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [isOn]);

  /** Named after the last month planned, which is what sets it apart. */
  async function suggestName() {
    const [lastMonth, list] = await Promise.all([
      send('guapwise/forecast-last-month'),
      send('guapwise/forecast-list'),
    ]);
    const month = monthUtils.format(lastMonth ?? shownMonth, 'MMM yyyy');
    return freeName(t('Until {{month}}', { month }), list);
  }

  async function toggle() {
    if (isSwitching) {
      return;
    }
    if (isOn) {
      setName(status.name ?? (await suggestName()));
      setNotes(status.notes ?? '');
      setIsLeaving(true);
    } else if (saved.length > 0 || hasDraft) {
      // Saved forecasts are offered first, so one isn't missed by starting
      // a blank forecast.
      setIsListOpen(true);
    } else {
      void start();
    }
  }

  async function leave(save: boolean, event?: FormEvent) {
    event?.preventDefault();
    setIsLeaving(false);
    await stop(
      save
        ? { name: name.trim() || (await suggestName()), notes: notes.trim() }
        : null,
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      <button
        ref={switchRef}
        type="button"
        data-guide="forecast"
        role="switch"
        aria-checked={isOn}
        title={t(
          'Forecast is a pretend copy of your budget. Undo and redo only work on changes made inside it, and your normal undo history comes back when you switch it off.',
        )}
        disabled={isSwitching}
        onClick={() => void toggle()}
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          minHeight: 36,
          padding: '0 10px 0 12px',
          borderRadius: 999,
          border: `1px solid ${isOn ? gw.goldRule : gw.line}`,
          background: isOn ? gw.goldSoft : 'transparent',
          boxShadow: isOn ? `0 0 14px ${gw.goldGlow}` : 'none',
          color: isOn ? gw.gold : gw.muted,
          font: 'inherit',
          fontSize: 13,
          fontWeight: 600,
          cursor: isSwitching ? 'progress' : 'pointer',
          whiteSpace: 'nowrap',
          transition: 'background 300ms, box-shadow 300ms, color 300ms',
          '&:hover': { color: isOn ? gw.goldHover : gw.text },
        })}
      >
        <Trans>Forecast</Trans>
        <span
          aria-hidden="true"
          style={{
            position: 'relative',
            width: 30,
            height: 18,
            borderRadius: 999,
            background: isOn ? gw.gold : gw.tile,
            transition: 'background 300ms',
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: 2,
              left: isOn ? 14 : 2,
              width: 14,
              height: 14,
              borderRadius: 999,
              background: isOn ? gw.onGold : gw.muted,
              transition: 'left 220ms ease, background 300ms',
            }}
          />
        </span>
      </button>
      {!isOn && (saved.length > 0 || hasDraft) && (
        <button
          ref={savedRef}
          type="button"
          aria-label={t('Saved forecasts')}
          aria-haspopup="dialog"
          onClick={() => setIsListOpen(true)}
          className={css({
            display: 'grid',
            placeItems: 'center',
            width: 26,
            height: 26,
            borderRadius: 999,
            border: 0,
            background: 'transparent',
            color: hasDraft ? gw.gold : gw.muted,
            cursor: 'pointer',
            '&:hover': { background: gw.tile, color: gw.text },
          })}
        >
          <SmallChevron />
        </button>
      )}

      <GwPopover
        triggerRef={switchRef}
        isOpen={isLeaving}
        onOpenChange={setIsLeaving}
        placement="bottom"
        width={300}
      >
        <form onSubmit={event => void leave(true, event)}>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>
            <Trans>Keep this forecast?</Trans>
          </div>
          <div style={{ fontSize: 13, color: gw.muted, marginBottom: 12 }}>
            <Trans>
              Your real budget is just as you left it, and its undo history is
              back too. Save this forecast to come back to it later.
            </Trans>
          </div>
          <input
            aria-label={t('Forecast name')}
            value={name}
            onChange={event => setName(event.target.value)}
            className={inputClass}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the pop-up opens to name the forecast
            autoFocus
          />
          <textarea
            aria-label={t('Notes')}
            placeholder={t('Notes (optional)')}
            value={notes}
            onChange={event => setNotes(event.target.value)}
            rows={2}
            className={inputClass}
            style={{ marginTop: 8, paddingTop: 8, resize: 'vertical' }}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <EditorButton onPress={() => void leave(false)}>
              <Trans>Discard</Trans>
            </EditorButton>
            <EditorButton type="submit" isPrimary>
              <Trans>Save</Trans>
            </EditorButton>
          </div>
        </form>
      </GwPopover>

      <GwPopover
        triggerRef={savedRef}
        isOpen={isListOpen}
        onOpenChange={setIsListOpen}
        placement="bottom"
        width={300}
        maxHeight={420}
      >
        <SavedForecastList
          saved={saved}
          hasDraft={hasDraft}
          onNew={() => {
            setIsListOpen(false);
            void start();
          }}
          onOpen={options => {
            setIsListOpen(false);
            void start(options);
          }}
          onChange={async () => {
            setSaved(await send('guapwise/forecast-list'));
            setHasDraft(await send('guapwise/forecast-has-draft'));
          }}
        />
      </GwPopover>
    </div>
  );
}

function SavedForecastList({
  saved,
  hasDraft,
  onNew,
  onOpen,
  onChange,
}: {
  saved: SavedForecast[];
  hasDraft: boolean;
  onNew: () => void;
  onOpen: (options: { savedId?: string; draft?: boolean }) => void;
  onChange: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newNotes, setNewNotes] = useState('');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <EditorButton isPrimary onPress={onNew}>
        <Trans>Start a new forecast</Trans>
      </EditorButton>
      {hasDraft && (
        <div
          style={{
            padding: 10,
            borderRadius: 10,
            background: gw.goldSoft,
            border: `1px solid ${gw.goldRule}`,
            fontSize: 13,
          }}
        >
          <div style={{ fontWeight: 700, color: gw.gold, marginBottom: 8 }}>
            <Trans>You left a forecast unfinished</Trans>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <EditorButton
              onPress={async () => {
                await send('guapwise/forecast-discard-draft');
                await onChange();
              }}
            >
              <Trans>Discard</Trans>
            </EditorButton>
            <EditorButton isPrimary onPress={() => onOpen({ draft: true })}>
              <Trans>Finish it</Trans>
            </EditorButton>
          </div>
        </div>
      )}
      {saved.length > 0 && (
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: gw.muted,
            textTransform: 'uppercase',
            letterSpacing: 0.4,
            padding: '4px 4px 0',
          }}
        >
          <Trans>Saved forecasts</Trans>
        </div>
      )}
      {saved.map(forecast =>
        renaming === forecast.id ? (
          <form
            key={forecast.id}
            onSubmit={async event => {
              event.preventDefault();
              await send('guapwise/forecast-update-saved', {
                id: forecast.id,
                name: newName.trim() || forecast.name,
                notes: newNotes.trim(),
              });
              setRenaming(null);
              await onChange();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
          >
            <input
              aria-label={t('Forecast name')}
              value={newName}
              onChange={event => setNewName(event.target.value)}
              className={inputClass}
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- renaming starts here
              autoFocus
            />
            <textarea
              aria-label={t('Notes')}
              placeholder={t('Notes (optional)')}
              value={newNotes}
              onChange={event => setNewNotes(event.target.value)}
              rows={2}
              className={inputClass}
              style={{ paddingTop: 8, resize: 'vertical' }}
            />
            <EditorButton type="submit" isPrimary>
              <Trans>Save</Trans>
            </EditorButton>
          </form>
        ) : (
          <div
            key={forecast.id}
            className={css({
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              borderRadius: 10,
              '&:hover': { background: gw.tile },
            })}
          >
            <button
              type="button"
              onClick={() => onOpen({ savedId: forecast.id })}
              className={css({
                flex: 1,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 2,
                padding: '8px 10px',
                border: 0,
                background: 'transparent',
                color: gw.text,
                font: 'inherit',
                textAlign: 'left',
                cursor: 'pointer',
              })}
            >
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: '100%',
                }}
              >
                {forecast.name}
              </span>
              {forecast.notes && (
                <span
                  style={{
                    fontSize: 12,
                    color: gw.text,
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {forecast.notes}
                </span>
              )}
              <span style={{ fontSize: 12, color: gw.muted }}>
                <Trans>
                  Saved{' '}
                  {{
                    date: monthUtils.format(
                      forecast.savedAt.slice(0, 10),
                      'd MMM yyyy',
                    ),
                  }}
                </Trans>
              </span>
            </button>
            <IconButton
              label={t('Rename or add notes')}
              onPress={() => {
                setNewName(forecast.name);
                setNewNotes(forecast.notes);
                setRenaming(forecast.id);
              }}
            >
              <PencilIcon />
            </IconButton>
            <IconButton
              label={t('Delete')}
              onPress={async () => {
                await send('guapwise/forecast-update-saved', {
                  id: forecast.id,
                  remove: true,
                });
                await onChange();
              }}
            >
              <CrossIcon />
            </IconButton>
          </div>
        ),
      )}
    </div>
  );
}

/**
 * The Expected money card, left of the 1 or 2 month selector while a
 * forecast is open: type an amount, press + and it is in.
 */
export function ExpectedMoneyCard({ month }: { month: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { status } = useForecast();
  const [text, setText] = useState('');
  const [isListOpen, setIsListOpen] = useState(false);
  const chipRef = useRef<HTMLButtonElement>(null);

  if (!status.active) {
    return null;
  }

  // On this month the money is expected today; on a later month, on its 1st
  const date =
    month === monthUtils.currentMonth()
      ? monthUtils.currentDay()
      : monthUtils.firstDayOfMonth(month);

  async function add(event: FormEvent) {
    event.preventDefault();
    const amount = readAmount(text, format);
    if (amount === 0) {
      return;
    }
    setText('');
    setForecastStatus(
      await send('guapwise/forecast-add-inflow', { amount, date }),
    );
  }

  const count = status.inflows.length;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: 4,
        borderRadius: 12,
        background: gw.surface,
        border: `1px solid ${gw.goldRule}`,
        // Gives way first when the window is narrow, so the buttons to its
        // right never wrap
        minWidth: 0,
        flex: '0 1 auto',
        overflow: 'hidden',
      }}
      title={t('Expected money')}
    >
      <form
        onSubmit={event => void add(event)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          // never smaller than a small box and the + button
          minWidth: 76,
        }}
      >
        <div
          className={css({
            position: 'relative',
            display: 'flex',
            width: 134,
            minWidth: 42,
            flexShrink: 1,
            // The hint inside follows the box's own width, so it never shows
            // cut off ("Expe…") when the header is tight.
            containerType: 'inline-size',
            containerName: 'gw-expected',
          })}
        >
          <input
            aria-label={t('Expected money')}
            value={text}
            onChange={event => setText(event.target.value)}
            inputMode="decimal"
            className={css({
              width: '100%',
              minWidth: 0,
              minHeight: 30,
              padding: '0 10px',
              borderRadius: 8,
              border: 0,
              background: 'transparent',
              color: gw.text,
              font: 'inherit',
              fontSize: 13,
              fontVariantNumeric: 'tabular-nums',
              '&:focus': { outline: 'none', background: gw.surfaceRaised },
              '@container (max-width: 600px)': { padding: '0 8px' },
            })}
          />
          {text === '' && (
            <span
              aria-hidden
              className={css({
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                padding: '0 10px',
                color: gw.muted,
                fontSize: 13,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                pointerEvents: 'none',
                '& .short': { display: 'none' },
                // A narrow header has room for a number only: the card's
                // tooltip says what it is
                '@container gw-expected (max-width: 118px)': {
                  padding: '0 8px',
                  '& .full': { display: 'none' },
                  '& .short': { display: 'inline' },
                },
              })}
            >
              <span className="full">
                <Trans>Expected money</Trans>
              </span>
              <span className="short">0.00</span>
            </span>
          )}
        </div>
        <button
          type="submit"
          aria-label={t('Add expected money')}
          className={css({
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            width: 30,
            height: 30,
            borderRadius: 999,
            border: 0,
            background: gw.gold,
            color: gw.onGold,
            cursor: 'pointer',
            '&:hover': { background: gw.goldHover },
          })}
        >
          <PlusIcon />
        </button>
      </form>
      <IncomeIdeasButton date={date} hideWhenNarrow={count > 0} />
      {count > 0 && (
        <button
          ref={chipRef}
          type="button"
          aria-haspopup="dialog"
          aria-label={t('{{count}} added, {{total}} in total', {
            count,
            total: format(status.inflowTotal, 'financial'),
          })}
          title={t('{{count}} added, {{total}} in total', {
            count,
            total: format(status.inflowTotal, 'financial'),
          })}
          onClick={() => setIsListOpen(true)}
          className={css({
            flexShrink: 0,
            minHeight: 30,
            padding: '0 10px',
            borderRadius: 8,
            border: 0,
            background: gw.tile,
            color: gw.text,
            font: 'inherit',
            fontSize: 13,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
            cursor: 'pointer',
            '&:hover': { background: gw.tileHover },
          })}
        >
          <span
            aria-hidden
            className={css({
              display: 'inline-grid',
              placeItems: 'center',
              minWidth: 18,
              height: 18,
              padding: '0 5px',
              borderRadius: 999,
              background: gw.goldSoft,
              color: gw.gold,
              fontSize: 11,
              fontWeight: 700,
            })}
          >
            {count}
          </span>
          <span
            className={css({
              marginLeft: 6,
              // The header is a size container (see PlanHeader): on a narrow
              // window only the count stays, the total is in the tooltip
              '@container (max-width: 600px)': { display: 'none' },
            })}
          >
            <PrivacyFilter>
              {format(status.inflowTotal, 'financial')}
            </PrivacyFilter>
          </span>
        </button>
      )}
      <GwPopover
        triggerRef={chipRef}
        isOpen={isListOpen && count > 0}
        onOpenChange={setIsListOpen}
        placement="bottom"
        width={380}
        maxHeight={460}
      >
        <InflowList
          inflows={status.inflows}
          total={status.inflowTotal}
          date={date}
        />
      </GwPopover>
    </div>
  );
}

function InflowList({
  inflows,
  total,
  date,
}: {
  inflows: ForecastInflow[];
  total: number;
  date: string;
}) {
  const format = useFormat();
  const ideas = useIncomeIdeas();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
        }}
      >
        <span style={{ fontSize: 15, fontWeight: 700 }}>
          <Trans>Expected money</Trans>
        </span>
        <span
          style={{
            fontSize: 15,
            fontWeight: 700,
            color: gw.green,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <PrivacyFilter>{format(total, 'financial')}</PrivacyFilter>
        </span>
      </div>
      {inflows.map(inflow => (
        <InflowRow key={inflow.id} inflow={inflow} />
      ))}
      {ideas && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            paddingTop: 10,
            borderTop: `1px solid ${gw.line}`,
          }}
        >
          <IncomeIdeasSections ideas={ideas} date={date} />
        </div>
      )}
    </div>
  );
}

function InflowRow({ inflow }: { inflow: ForecastInflow }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: accounts = [] } = useOnBudgetAccounts();
  const [label, setLabel] = useState(inflow.label);
  const [amount, setAmount] = useState(
    format(inflow.amount, 'financial').replace(/[^0-9.,-]/g, ''),
  );

  async function update(change: {
    amount?: number;
    date?: string;
    label?: string;
    accountId?: string | null;
    remove?: boolean;
  }) {
    setForecastStatus(
      await send('guapwise/forecast-update-inflow', {
        id: inflow.id,
        ...change,
      }),
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 10,
        borderRadius: 12,
        background: gw.surfaceRaised,
      }}
    >
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          aria-label={t('Label')}
          value={label}
          onChange={event => setLabel(event.target.value)}
          onBlur={() => label !== inflow.label && void update({ label })}
          className={inputClass}
          style={{ flex: 1, minHeight: 34 }}
        />
        <input
          aria-label={t('Amount')}
          value={amount}
          inputMode="decimal"
          onChange={event => setAmount(event.target.value)}
          onBlur={() => {
            const value = readAmount(amount, format);
            if (value !== 0 && value !== inflow.amount) {
              void update({ amount: value });
            }
          }}
          className={inputClass}
          style={{
            width: 104,
            minHeight: 34,
            textAlign: 'right',
            fontVariantNumeric: 'tabular-nums',
          }}
        />
        <IconButton
          label={t('Remove')}
          onPress={() => void update({ remove: true })}
        >
          <CrossIcon />
        </IconButton>
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="date"
          aria-label={t('Date')}
          value={inflow.date}
          onChange={event =>
            event.target.value && void update({ date: event.target.value })
          }
          className={inputClass}
          style={{ width: 150, minHeight: 34 }}
        />
        <select
          aria-label={t('Account')}
          value={inflow.accountId ?? ''}
          onChange={event =>
            void update({ accountId: event.target.value || null })
          }
          className={inputClass}
          style={{ flex: 1, minHeight: 34 }}
        >
          <option value="">
            <Trans>Expected money</Trans>
          </option>
          {accounts
            .filter(account => account.name !== 'Expected money')
            .map(account => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
        </select>
      </div>
      {inflow.arrived && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 10,
            background: gw.greenSoft,
            fontSize: 12,
            color: gw.text,
          }}
        >
          <span style={{ flex: 1 }}>
            <PrivacyFilter>
              {t(
                'Looks like it arrived: {{amount}} from {{payee}} on {{date}}',
                {
                  amount: format(inflow.arrived.amount, 'financial'),
                  payee: inflow.arrived.payee,
                  date: monthUtils.format(inflow.arrived.date, 'd MMM'),
                },
              )}
            </PrivacyFilter>
          </span>
          <button
            type="button"
            onClick={() => void update({ remove: true })}
            className={css({
              padding: '4px 8px',
              borderRadius: 8,
              border: 0,
              background: gw.green,
              color: gw.onGreen,
              font: 'inherit',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            })}
          >
            <Trans>Tick off</Trans>
          </button>
        </div>
      )}
    </div>
  );
}

/** A small gold tag on the Unassigned card while a forecast is open. */
export function ForecastTag() {
  const { status } = useForecast();
  if (!status.active) {
    return null;
  }
  return (
    <span
      style={{
        position: 'absolute',
        // Under the card: above it there is no room, and it was cut off.
        bottom: -9,
        left: '50%',
        transform: 'translateX(-50%)',
        padding: '2px 10px',
        borderRadius: 999,
        background: gw.gold,
        color: gw.onGold,
        fontSize: 10,
        fontWeight: 800,
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        whiteSpace: 'nowrap',
        boxShadow: `0 0 12px ${gw.goldGlow}`,
        pointerEvents: 'none',
      }}
    >
      {status.name ?? <Trans>Forecast</Trans>}
    </span>
  );
}

function IconButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onPress}
      className={css({
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
        width: 30,
        height: 30,
        borderRadius: 8,
        border: 0,
        background: 'transparent',
        color: gw.muted,
        cursor: 'pointer',
        '&:hover': { background: gw.tileHover, color: gw.text },
      })}
    >
      {children}
    </button>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M7 2v10M2 7h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path
        d="M2.5 2.5l7 7M9.5 2.5l-7 7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true">
      <path
        d="M8.5 2l2.5 2.5L4.5 11H2V8.5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SmallChevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path
        d="M2 3.5L5 6.5L8 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
