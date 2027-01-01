/* The frame around every page of guapwise.eu/guides. Plain HTML. */

type Link = { id: string; title: string; line?: string; words?: string };
type Group = { title: string; line?: string; links: readonly Link[] };

const APP = 'https://app.guapwise.eu/';
const SITE = 'https://guapwise.eu/';

const escape = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll("'", "'");

/** A line of its own for each block, so a change is easy to read in git. */
const onLines = (html: string) =>
  html.replace(
    /(?<!\n *)(<(?:p|ul|ol|li|dl|dt|dd|div|details|summary|figure|h2|h3|table|tr|pre|section)\b|<\/(?:ul|ol|dl|details|table|section)>)/g,
    '\n$1',
  );

function page({
  path,
  title,
  description,
  body,
}: {
  /** From the root of the site, such as `guides/targets/`. */
  path: string;
  title: string;
  description: string;
  body: string;
}) {
  const root = '../'.repeat(path.split('/').length - 1);
  return `<!doctype html>
<html lang="en">
  <head>
    <!-- Made by website.test.tsx from the app's guides: see CLAUDE.md. Don't change it here. -->
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(description)}" />
    <meta name="theme-color" content="#181020" />
    <link rel="canonical" href="${SITE}${path}" />
    <meta property="og:title" content="${escape(title)}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:image" content="${SITE}pictures/share.png" />
    <link rel="icon" href="${root}pictures/logo.svg?v=2" type="image/svg+xml" />
    <link rel="icon" href="${root}favicon.ico?v=2" sizes="48x48" />
    <link rel="apple-touch-icon" href="${root}pictures/apple-touch-icon.png?v=2" />
    <link rel="stylesheet" href="${root}home.css" />
    <link rel="stylesheet" href="${root}guides/guides.css" />
    <script src="${root}guides/guides.js"></script>
  </head>
  <body>
    <a class="skip" href="#main">Skip to the page</a>
    <header class="wrap top">
      <a class="brand" href="${root}">
        <img src="${root}pictures/logo.svg" alt="" width="44" height="44" />GuapWise
      </a>
      <nav aria-label="Main">
        <a href="${root}guides/">Guides</a>
        <a href="${root}compare/">Compared with YNAB</a>
        <a class="demo-small" href="${APP}?demo">Try the demo</a>
      </nav>
    </header>
${onLines(body)}
    <footer>
      <div class="wrap">
        <div class="small">
          <a href="${root}">Back to the home page</a>
          <nav aria-label="Small print">
            <a href="${root}guides/">All guides</a>
            <a href="${root}privacy.html">Privacy</a>
            <a href="${root}legal.html">Legal notice</a>
            <a href="mailto:hello@guapwise.eu">hello@guapwise.eu</a>
          </nav>
        </div>
      </div>
    </footer>
  </body>
</html>
`;
}

const DEVICE_SWITCH = `<div class="device needs-script" role="group" aria-label="Show the steps for"><button type="button" data-device="laptop">Laptop</button><button type="button" data-device="phone">Phone</button></div>`;

/** One guide, or one page about GuapWise, beside the list of all of them. */
export function readingPage({
  id,
  title,
  line,
  body,
  groups,
  isWide = false,
}: Link & {
  line: string;
  body: string;
  groups: readonly Group[];
  isWide?: boolean;
}) {
  const all = groups.flatMap(group => group.links);
  const next = all[all.findIndex(link => link.id === id) + 1];
  const list = groups
    .map(group => {
      const isOpen = group.links.some(link => link.id === id);
      const links = group.links
        .map(
          link =>
            `<li><a href="../${link.id}/"${link.id === id ? ' aria-current="page"' : ''}>${escape(link.title)}</a></li>`,
        )
        .join('');
      return `<details${isOpen ? ' open' : ''}><summary>${escape(group.title)}</summary><ul>${links}</ul></details>`;
    })
    .join('');
  return page({
    path: `guides/${id}/`,
    title: `${title} · GuapWise`,
    description: line,
    body: `    <div class="wrap book">
      <main id="main" class="guide${isWide ? ' wide' : ''}">
        <a class="back" href="../">All guides</a>
        <h1>${escape(title)}</h1>
        <p class="lead">${escape(line)}</p>
        ${body.includes('data-for=') ? DEVICE_SWITCH : ''}
        <div class="guide-text">${body}</div>
        <p class="onward">${
          next
            ? `<a class="next" href="../${next.id}/"><small>Next</small>${escape(next.title)}</a>`
            : ''
        }<a href="${APP}?demo">Try it in the demo</a></p>
      </main>
      <nav class="contents" aria-label="All guides">${list}</nav>
    </div>`,
  });
}

/** guapwise.eu/guides: what to read first, a search, and the whole list. */
export function guidesIndex({
  help,
  guides,
  about,
  answers,
}: {
  help: readonly Link[];
  guides: readonly Group[];
  about: Group;
  /** Problems and words: only the search shows them. */
  answers: ReadonlyArray<{ id: string; title: string; text: string }>;
}) {
  const row = ({ id, title, line = '', words = '' }: Link) =>
    `<li data-words="${escape(`${title} ${line} ${words}`)}"><a href="${id}/">${escape(title)}<small>${escape(line)}</small></a></li>`;
  const section = ({ title, line, links }: Group) =>
    `<section class="shelf"><h2>${escape(title)}</h2>${line ? `<p>${escape(line)}</p>` : ''}<ul class="rows">${links.map(row).join('')}</ul></section>`;
  return page({
    path: 'guides/',
    title: 'Guides · GuapWise',
    description:
      'Short guides for every part of GuapWise, and everything there is to know about it.',
    body: `    <main id="main" class="wrap library">
      <h1>Guides</h1>
      <p class="lead">Short ones, for every part of GuapWise. The same as inside the app.</p>
      <label class="search needs-script"><span>Search the guides</span><input type="search" placeholder="Try: bank, red, target" autocomplete="off" /></label>
      <p class="nothing" hidden>Nothing found. Try one simple word, or <a href="mailto:hello@guapwise.eu">ask me</a>.</p>
      <ul class="first">
        <li><a href="what-a-budget-is/"><b>New to budgeting</b>Start with the idea, in five short guides.</a></li>
        <li><a href="../compare/#from-ynab"><b>Coming from YNAB</b>What things are called here, and how to move.</a></li>
        <li><a href="${APP}?demo"><b>Just show me</b>A made-up budget to play with. No sign-up.</a></li>
        ${help.map(({ id, title, line = '' }) => `<li><a href="${id}/"><b>${escape(title)}</b>${escape(line)}</a></li>`).join('')}
      </ul>
      ${guides.map(section).join('')}
      ${section(about).replace('class="shelf"', 'class="shelf about"')}
      <section class="shelf answers" hidden><h2>Quick answers</h2><ul class="rows">${answers
        .map(
          ({ id, title, text }) =>
            `<li data-words="${escape(`${title} ${text}`)}"><a href="${id}/">${escape(title)}<small>${escape(text)}</small></a></li>`,
        )
        .join('')}</ul></section>
    </main>`,
  });
}

export function sitemap(paths: readonly string[]) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(path => `  <url><loc>${SITE}${path}</loc></url>`).join('\n')}
</urlset>
`;
}
