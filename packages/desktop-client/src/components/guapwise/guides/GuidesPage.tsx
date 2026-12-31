import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { tokens } from '@actual-app/components/tokens';
import { css } from '@emotion/css';

import { gw } from '#components/guapwise/tokens';
import { MobileBackButton } from '#components/mobile/MobileBackButton';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { MobilePageHeader, Page } from '#components/Page';
import { useNavigate } from '#hooks/useNavigate';

import { FirstMonthCard } from './FirstMonthCard';
import { GuideButton } from './GuideButton';
import { GUIDE_IDS, GUIDE_LEVELS, isGuideId } from './guideIds';
import type { GuideId } from './guideIds';
import { openGuide, startShowMe, useGuideStore } from './guideStore';
import { matchesSearch } from './matchesSearch';
import { useStuck } from './stuck';
import { useGuideInfo, useLevelInfo } from './useGuides';
import { useGuidesRead } from './useGuidesRead';
import { useWords } from './words';

/**
 * Guides: everything there is to read, plus the word list, the answers for
 * when you are stuck, and the guided first month. `/guides/<id>` opens one.
 */
export function GuidesPage() {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const navigate = useNavigate();
  const { section } = useParams();
  const { openId, isSmall, show } = useGuideStore();

  useEffect(() => {
    if (isGuideId(section)) {
      openGuide(section);
    }
  }, [section]);

  // The reader sits on the right: the list keeps clear of it
  const isReading = openId !== null && !isSmall && !show && !isNarrowWidth;

  return (
    <Page
      header={
        isNarrowWidth ? (
          <MobilePageHeader
            title={t('Guides')}
            leftContent={
              <MobileBackButton
                onPress={() => navigate(section ? '/guides' : '/more')}
              />
            }
          />
        ) : (
          t('Guides')
        )
      }
    >
      <div
        style={{
          boxSizing: 'border-box',
          width: '100%',
          maxWidth: 860,
          padding: isNarrowWidth
            ? `4px 6px ${MOBILE_NAV_SPACE}`
            : '14px 0 40px',
          marginRight: isReading ? 420 : 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          color: gw.text,
          fontFamily: gw.font,
          fontSize: 14,
          lineHeight: 1.5,
        }}
      >
        {section === 'words' ? (
          <Words />
        ) : section === 'stuck' ? (
          <Stuck />
        ) : (
          <Library />
        )}
      </div>
    </Page>
  );
}

/** On the phone: the same soft cards as the other screens. */
const softCard = {
  [`@media (max-width: ${tokens.breakpoint_small})`]: {
    borderRadius: 22,
    borderColor: 'transparent',
  },
};

const searchClass = css({
  boxSizing: 'border-box',
  width: '100%',
  minHeight: 44,
  padding: '0 14px',
  borderRadius: 12,
  border: `1px solid ${gw.line}`,
  background: gw.surface,
  color: gw.text,
  font: 'inherit',
  fontSize: 15,
  outline: 'none',
  '&::placeholder': { color: gw.muted },
  '&:focus': { borderColor: gw.gold },
  // On the phone: the same soft cards as the other screens
  [`@media (max-width: ${tokens.breakpoint_small})`]: {
    minHeight: 48,
    borderRadius: 16,
    borderColor: 'transparent',
    fontSize: 16,
  },
});

function Library() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const info = useGuideInfo();
  const levels = useLevelInfo();
  const words = useWords();
  const problems = useStuck();
  const { read } = useGuidesRead();
  const [search, setSearch] = useState('');

  const isSearching = search.trim() !== '';
  const foundGuides = GUIDE_IDS.filter(id =>
    matchesSearch(
      search,
      `${info[id].title} ${info[id].line} ${info[id].words}`,
    ),
  );
  const foundProblems = problems.filter(each =>
    matchesSearch(search, `${each.problem} ${each.answer}`),
  );
  const foundWords = words.filter(each => matchesSearch(search, each.word));

  return (
    <>
      <input
        type="search"
        value={search}
        onChange={event => setSearch(event.target.value)}
        placeholder={t('What do you want to know?')}
        aria-label={t('Search the guides')}
        className={searchClass}
      />
      {isSearching ? (
        <>
          {foundGuides.length + foundProblems.length + foundWords.length ===
            0 && (
            <p style={{ margin: 0, color: gw.muted }}>
              <Trans>
                Nothing found. Try one simple word, such as bank, red or target.
              </Trans>
            </p>
          )}
          {foundGuides.length > 0 && (
            <GuideList title={t('Guides')} ids={foundGuides} read={read} />
          )}
          {foundProblems.length > 0 && (
            <Section title={t('When you are stuck')}>
              {foundProblems.map(each => (
                <Problem key={each.problem} {...each} />
              ))}
            </Section>
          )}
          {foundWords.length > 0 && (
            <Section title={t('Words')}>
              {foundWords.map(each => (
                <Word key={each.word} {...each} />
              ))}
            </Section>
          )}
        </>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Tile
              title={t('I am stuck')}
              line={t('Find what you see, and what to do about it.')}
              onClick={() => void navigate('/guides/stuck')}
            />
            <Tile
              title={t('What the words mean')}
              line={t('Every word GuapWise uses, in one line each.')}
              onClick={() => void navigate('/guides/words')}
            />
            <Tile
              title={t('Show me around')}
              line={t('A one-minute tour of the app.')}
              onClick={() => startShowMe('tour')}
            />
          </div>
          <FirstMonthCard isInGuides />
          {GUIDE_LEVELS.map(level => (
            <GuideList
              key={level.id}
              title={levels[level.id].title}
              line={levels[level.id].line}
              ids={level.guides}
              read={read}
            />
          ))}
        </>
      )}
    </>
  );
}

function Tile({
  title,
  line,
  onClick,
}: {
  title: string;
  line: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={css({
        flex: '1 1 200px',
        padding: '14px 16px',
        borderRadius: 14,
        border: `1px solid ${gw.line}`,
        background: gw.surface,
        color: gw.text,
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        '&:hover': { borderColor: gw.gold },
        ...softCard,
      })}
    >
      <div style={{ fontSize: 15, fontWeight: 700 }}>{title}</div>
      <div style={{ color: gw.muted, fontSize: 13 }}>{line}</div>
    </button>
  );
}

function Section({
  title,
  line,
  children,
}: {
  title: string;
  line?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{title}</h2>
      {line && <p style={{ margin: 0, color: gw.muted }}>{line}</p>}
      <div
        className={css({
          marginTop: 10,
          borderRadius: 14,
          border: `1px solid ${gw.line}`,
          background: gw.surface,
          overflow: 'hidden',
          ...softCard,
        })}
      >
        {children}
      </div>
    </section>
  );
}

function GuideList({
  title,
  line,
  ids,
  read,
}: {
  title: string;
  line?: string;
  ids: readonly GuideId[];
  read: readonly GuideId[];
}) {
  const info = useGuideInfo();
  const { openId } = useGuideStore();
  return (
    <Section title={title} line={line}>
      {ids.map(id => (
        <button
          key={id}
          type="button"
          onClick={() => openGuide(id)}
          className={css({
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            width: '100%',
            padding: '10px 16px',
            border: 0,
            borderBottom: `1px solid ${gw.line}`,
            '&:last-child': { borderBottom: 0 },
            background: openId === id ? gw.goldSoft : 'transparent',
            color: gw.text,
            font: 'inherit',
            textAlign: 'left',
            cursor: 'pointer',
            '&:hover': {
              background: openId === id ? gw.goldSoft : gw.rowHover,
            },
          })}
        >
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 600 }}>
              {info[id].title}
            </span>
            <span style={{ display: 'block', color: gw.muted, fontSize: 13 }}>
              {info[id].line}
            </span>
          </span>
          {read.includes(id) && (
            <span style={{ color: gw.green, fontSize: 12.5, flexShrink: 0 }}>
              <Trans>Read</Trans>
            </span>
          )}
        </button>
      ))}
    </Section>
  );
}

function BackToGuides() {
  const navigate = useNavigate();
  return (
    <div>
      <GuideButton onClick={() => void navigate('/guides')}>
        <Trans>Back to all guides</Trans>
      </GuideButton>
    </div>
  );
}

function RowBox({ children }: { children: ReactNode }) {
  return (
    <div
      className={css({
        padding: '12px 16px',
        borderBottom: `1px solid ${gw.line}`,
        '&:last-child': { borderBottom: 0 },
      })}
    >
      {children}
    </div>
  );
}

function ReadMore({ id }: { id: GuideId }) {
  const info = useGuideInfo();
  return (
    <button
      type="button"
      onClick={() => openGuide(id)}
      className={css({
        padding: '4px 0',
        border: 0,
        background: 'none',
        font: 'inherit',
        fontSize: 13,
        color: gw.lilac,
        textAlign: 'left',
        cursor: 'pointer',
        '&:hover': { textDecoration: 'underline' },
      })}
    >
      {info[id].title}
    </button>
  );
}

function Problem({
  problem,
  answer,
  guides,
}: ReturnType<typeof useStuck>[number]) {
  return (
    <RowBox>
      <div style={{ fontWeight: 600 }}>{problem}</div>
      <div style={{ color: gw.muted }}>{answer}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 16 }}>
        {guides.map(id => (
          <ReadMore key={id} id={id} />
        ))}
      </div>
    </RowBox>
  );
}

function Word({ word, meaning, guide }: ReturnType<typeof useWords>[number]) {
  return (
    <RowBox>
      <div style={{ fontWeight: 600 }}>{word}</div>
      <div style={{ color: gw.muted }}>{meaning}</div>
      <ReadMore id={guide} />
    </RowBox>
  );
}

function Stuck() {
  const { t } = useTranslation();
  const problems = useStuck();
  return (
    <>
      <BackToGuides />
      <Section
        title={t('I am stuck')}
        line={t('Find what you see. Nothing here can break your budget.')}
      >
        {problems.map(each => (
          <Problem key={each.problem} {...each} />
        ))}
      </Section>
      <p style={{ margin: 0, color: gw.muted }}>
        <Trans>
          Not in the list? Search all guides with one simple word, or start the
          guided first month again.
        </Trans>
      </p>
    </>
  );
}

function Words() {
  const { t } = useTranslation();
  const words = useWords();
  return (
    <>
      <BackToGuides />
      <Section
        title={t('What the words mean')}
        line={t('The words GuapWise uses, from A to Z.')}
      >
        {words.map(each => (
          <Word key={each.word} {...each} />
        ))}
      </Section>
    </>
  );
}
