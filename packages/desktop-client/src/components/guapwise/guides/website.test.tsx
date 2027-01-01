import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderHook } from '@testing-library/react';
import remarkGfm from 'remark-gfm';

import { TestProviders } from '#mocks';

import { GUIDE_LEVELS } from './guideIds';
import type { GuideId } from './guideIds';
import { OWN_SERVER_STEPS_URL } from './ownServerSteps';
import { useStuck } from './stuck';
import { GUIDE_BODIES, useGuideInfo, useLevelInfo } from './useGuides';
import { GuideLink } from './WebsiteGuideText';
import { guidesIndex, readingPage, sitemap } from './websiteHtml';
import { HELP_PAGES, PICTURES, WEBSITE_PAGES } from './websitePages';
import type { Picture } from './websitePages';
import { useWords } from './words';

/*
 * Makes guapwise.eu/guides (home-page/guides/) out of the app's own guides,
 * and fails when the two no longer say the same. After a change:
 *
 *   yarn workspace @actual-app/web run test src/components/guapwise/guides/website -u
 */

vi.mock('#components/guapwise/guides/GuideText', () =>
  vi.importActual('./WebsiteGuideText'),
);

const repo = join(__dirname, '../../../../../..');
const site = join(repo, 'home-page');

const {
  result: {
    current: { info, levels, stuck, words },
  },
} = renderHook(
  () => ({
    info: useGuideInfo(),
    levels: useLevelInfo(),
    stuck: useStuck(),
    words: useWords(),
  }),
  { wrapper: TestProviders },
);

const guideGroups = GUIDE_LEVELS.map(level => ({
  ...levels[level.id],
  links: level.guides.map(id => ({ id, ...info[id] })),
}));
const about = {
  title: 'Everything about GuapWise',
  line: "What it does, how it works, and what it can't do.",
  links: WEBSITE_PAGES,
};
const help = Object.values(HELP_PAGES);
const groups = [...guideGroups, about, { title: 'Quick help', links: help }];

function picture({ file, alt }: Picture, device?: 'laptop' | 'phone') {
  return (
    <figure
      data-for={device}
      className={file.startsWith('phone-') ? 'phone' : undefined}
    >
      <img src={`../pictures/${file}`} alt={alt} loading="lazy" />
    </figure>
  );
}

/**
 * Every picture with its size, so the page doesn't jump while it loads. They
 * are taken at twice the size they show at.
 */
const withSizes = (html: string) =>
  html.replace(
    /<img ([^>]*)src="\.\.\/pictures\/([^"]+)"/g,
    (_, rest, file) => {
      const header = readFileSync(join(site, 'guides/pictures', file));
      const width = (header.readUInt16LE(26) & 0x3fff) / 2;
      const height = (header.readUInt16LE(28) & 0x3fff) / 2;
      return `<img ${rest}src="../pictures/${file}" width="${Math.round(width)}" height="${Math.round(height)}"`;
    },
  );

/** Curly apostrophes, as on the rest of the site; commands stay as they are. */
const withCurlyQuotes = (html: string) =>
  html
    .split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>|<[^>]+>)/)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(/(\p{L})(?:'|&#x27;|&#39;)(?=\p{L})/gu, '$1\u2019'),
    )
    .join('');

/** The guide's text, with its picture before the folded extras. */
function guideHtml(id: GuideId) {
  const Body = GUIDE_BODIES[id];
  const page = document.createElement('div');
  page.innerHTML = renderToStaticMarkup(<Body />);
  const { laptop, phone } = PICTURES[id] ?? {};
  const pictures = renderToStaticMarkup(
    <>
      {laptop && picture(laptop, phone ? 'laptop' : undefined)}
      {phone && picture(phone, laptop ? 'phone' : undefined)}
    </>,
  );
  const folded = [...page.children].find(
    each => each.matches('details') || each.querySelector('details'),
  );
  if (folded) folded.insertAdjacentHTML('beforebegin', pictures);
  else page.insertAdjacentHTML('beforeend', pictures);
  return page.innerHTML.replaceAll(OWN_SERVER_STEPS_URL, '../server-setup/');
}

function pageHtml(id: string) {
  if (id !== 'server-setup') {
    return readFileSync(join(__dirname, 'websitePages', `${id}.html`), 'utf8');
  }
  const steps = readFileSync(
    join(repo, 'docs/guapwise/own-server-guide.md'),
    'utf8',
  );
  return renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={[remarkGfm]}>
      {steps.replace(/^# .*\n/, '')}
    </ReactMarkdown>,
  );
}

const readOn = (ids: readonly GuideId[]) => (
  <span className="read-on">
    {ids.map(id => (
      <GuideLink key={id} to={id}>
        {info[id].title}
      </GuideLink>
    ))}
  </span>
);

type Page = {
  id: string;
  title: string;
  line: string;
  body: string;
  isWide?: boolean;
};
const pages: Record<string, Page> = {
  ...Object.fromEntries(
    guideGroups
      .flatMap(group => group.links)
      .map(link => [link.id, { ...link, body: guideHtml(link.id) }]),
  ),
  ...Object.fromEntries(
    WEBSITE_PAGES.map(each => [
      each.id,
      { ...each, body: pageHtml(each.id), isWide: each.id === 'everything' },
    ]),
  ),
  stuck: {
    ...HELP_PAGES.stuck,
    body: renderToStaticMarkup(
      <dl className="answers">
        {stuck.map(({ problem, answer, guides }) => (
          <div key={problem}>
            <dt>{problem}</dt>
            <dd>
              {answer}
              {readOn(guides)}
            </dd>
          </div>
        ))}
      </dl>,
    ),
  },
  words: {
    ...HELP_PAGES.words,
    body: renderToStaticMarkup(
      <dl className="answers">
        {words.map(({ word, meaning, guide }) => (
          <div key={word}>
            <dt>{word}</dt>
            <dd>
              {meaning}
              {readOn([guide])}
            </dd>
          </div>
        ))}
      </dl>,
    ),
  },
};

describe('guapwise.eu/guides', () => {
  it.each(Object.values(pages))('$id is up to date', async each => {
    await expect(
      withCurlyQuotes(
        readingPage({ ...each, body: withSizes(each.body), groups }),
      ),
    ).toMatchFileSnapshot(join(site, 'guides', each.id, 'index.html'));
  });

  it('lists them all', async () => {
    await expect(
      withCurlyQuotes(
        guidesIndex({
          help,
          guides: guideGroups,
          about,
          answers: [
            ...stuck.map(({ problem, answer }) => ({
              id: 'stuck',
              title: problem,
              text: answer,
            })),
            ...words.map(({ word, meaning }) => ({
              id: 'words',
              title: word,
              text: meaning,
            })),
          ],
        }),
      ),
    ).toMatchFileSnapshot(join(site, 'guides/index.html'));
    await expect(
      sitemap([
        '',
        'ng/',
        'compare/',
        'guides/',
        ...Object.keys(pages).map(id => `guides/${id}/`),
      ]),
    ).toMatchFileSnapshot(join(site, 'sitemap.xml'));
  });

  it('only links to guides and pictures that exist', () => {
    const files = readdirSync(join(site, 'guides/pictures'));
    for (const { body } of Object.values(pages)) {
      for (const [, id] of body.matchAll(/href="\.\.\/([a-z][a-z-]*)\/"/g)) {
        expect(Object.keys(pages)).toContain(id);
      }
      for (const [, file] of body.matchAll(/"\.\.\/pictures\/([^"]+)"/g)) {
        expect(files).toContain(file);
      }
    }
    for (const page of ['index.html', 'ng/index.html', 'compare/index.html']) {
      const html = readFileSync(join(site, page), 'utf8');
      for (const [, id] of html.matchAll(
        /href="(?:\.\.\/)?guides\/([a-z-]+)\/"/g,
      )) {
        expect(Object.keys(pages)).toContain(id);
      }
      for (const [, file] of html.matchAll(/guides\/pictures\/([^"]+)"/g)) {
        expect(files).toContain(file);
      }
    }
  });

  it('uses our own words', () => {
    for (const { id, body } of Object.values(pages)) {
      expect(body, id).not.toMatch(
        /ynab|ready to assign|auto-?assign|underfunded|snooz|age of money|cost to be me/i,
      );
    }
  });
});
