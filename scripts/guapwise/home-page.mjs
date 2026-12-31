// Puts the public home page (home-page/) into a folder.
//
//   node scripts/guapwise/home-page.mjs <folder>            the real thing
//   node scripts/guapwise/home-page.mjs <folder> --preview  for a look
//
// The real thing is refused while a "to-fill" gap is left in the pages.
// Vercel runs --preview after each build, so a pull request shows the page at
// /home/ with its demo buttons opening that same preview. It does nothing for
// Vercel's production address: merging never makes the page public.
// Beside it, /home-with-sync/ shows the lines that are waiting for the shared
// server (home-page-with-sync.mjs).
import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withSync } from './home-page-with-sync.mjs';

const source = join(dirname(fileURLToPath(import.meta.url)), '../../home-page');
const APP = 'https://guapwise.vercel.app/';
const preview = process.argv.includes('--preview');
const folder = process.argv.slice(2).find(arg => !arg.startsWith('--'));
if (!folder) {
  console.error('Which folder? node scripts/guapwise/home-page.mjs <folder>');
  process.exit(1);
}

if (preview && process.env.VERCEL_ENV === 'production') {
  console.log('Home page: left out, this is not a preview.');
  process.exit(0);
}

// Also the ones in folders, such as ng/index.html
const pages = readdirSync(source, { recursive: true }).filter(name =>
  name.endsWith('.html'),
);
const read = name => readFileSync(join(source, name), 'utf8');
const unfinished = pages.filter(name => read(name).includes('to-fill'));
if (unfinished.length > 0 && !preview) {
  console.error(
    `Not ready, something is still to fill in: ${unfinished.join(', ')}`,
  );
  process.exit(1);
}

const target = resolve(folder);
cpSync(source, target, { recursive: true });
if (preview) {
  const toPreview = text =>
    text.replaceAll(APP, '/').replaceAll('https://app.guapwise.eu/', '/');
  const targetWithSync = `${target}-with-sync`;
  cpSync(source, targetWithSync, { recursive: true });
  for (const name of pages) {
    writeFileSync(join(target, name), toPreview(read(name)));
    writeFileSync(
      join(targetWithSync, name),
      toPreview(withSync(name, read(name))),
    );
  }
}
console.log(`Home page: ready in ${target}`);
