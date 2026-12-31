// What the public home page says once laptop and phone can share a budget
// (scripts/guapwise/shared-server). Until that server is up, these lines would
// be untrue, so home-page/ keeps the old ones and a preview shows both: /home/
// as it is now, /home-with-sync/ as it will be.
//
// Once the server works: node scripts/guapwise/home-page-with-sync.mjs
// It changes the files in home-page/. Then merge, publish, and delete this
// file. It stops when a line it wants to change is no longer there.

// oxlint-disable actual/typography -- the home page has curly quotes
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OLD_APP = 'https://guapwise.vercel.app/';
const NEW_APP = 'https://app.guapwise.eu/';

const BOTH = [
  [
    '<li>Free, with no account</li>',
    "<li>Free, and you don't need an account</li>",
  ],
  [
    "<li>One device: laptop and phone don't share</li>",
    `<li>
                Laptop and phone: sign in with your email, and it's on my server
                too
              </li>`,
  ],
  [
    `              It runs on your device or your server, so it costs me next to
              nothing. It's built on Actual Budget, which is open source.`,
    `              It runs on your device, so it costs me next to nothing. Sharing
              between laptop and phone is free while GuapWise is in beta. It's
              built on Actual Budget, which is open source.`,
  ],
];

const question = lostDevice => [
  `          <details>
            <summary>${lostDevice}</summary>`,
  `          <details>
            <summary>Can my laptop and phone share a budget?</summary>
            <p>
              Yes. Sign in with your email on both; there's no password to
              remember. It's by invitation for now, so
              <a href="mailto:hello@guapwise.eu">write to me</a> for one. Your
              budget is then kept on my server in Paris too. See
              <a href="PRIVACY">who can see it</a>.
            </p>
          </details>
          <details>
            <summary>${lostDevice}</summary>`,
];

const CHANGES = {
  'index.html': [
    ...BOTH,
    question('What if I lose my laptop?').map(text =>
      text.replace('PRIVACY', 'privacy.html#signing-in'),
    ),
  ],
  'ng/index.html': [
    ...BOTH,
    question('What if I lose my phone or laptop?').map(text =>
      text.replace('PRIVACY', '../privacy.html#signing-in'),
    ),
  ],
  'privacy.html': [
    [
      'No cookies, no trackers, and your budget stays on your device."',
      'No cookies, no trackers, and your budget stays on your device unless you sign in."',
    ],
    [
      '<p class="lead">I don\'t track you, and I can\'t see your budget.</p>',
      `<p class="lead">
        I don't track you. Your budget stays on your device, unless you choose
        to sign in.
      </p>`,
    ],
    [
      `          Your budget is saved in your browser, on your device. It isn't sent to
          me.`,
      `          Without signing in, your budget is saved in your browser, on your
          device. It isn't sent to me.`,
    ],
    [
      `          The app's files, the demo included, come from Vercel, a company in the
          United States. To send them, Vercel sees your IP address and which
          browser you use. See
          <a href="https://vercel.com/legal/privacy-notice"
            >Vercel's privacy notice</a
          >.`,
      `          The app's files, the demo included, come from my server in Paris, which
          I rent from Oracle. It needs your IP address to send them, and doesn't
          keep a log of visits.`,
    ],
    [
      `      <h2>If you write to me</h2>`,
      `      <h2 id="signing-in">If you sign in</h2>
      <p>
        You can sign in to have the same budget on your laptop and phone. You
        never have to. Then the server in Paris keeps:
      </p>
      <ul>
        <li>your email address;</li>
        <li>
          your budget: accounts, payments, categories, everything you put in it;
        </li>
        <li>
          which devices are signed in (the kind of browser, since when, and when
          last used), so that you can sign one out.
        </li>
      </ul>
      <p>
        <strong>Who can see it?</strong> Not the other people who sign in. The
        connection is encrypted, but the budget on the server isn't encrypted
        with a key only you have. So I could technically open it. I don't. If
        you don't want to rely on that, don't sign in, or run a server of your
        own.
      </p>
      <p>
        <strong>For how long?</strong> Until you delete your account in the app,
        under Settings, General. It's gone from the server at once, and from the
        nightly copies within 14 days. An email address that only asked for a
        code is deleted within two days, and from the copies within 14 more.
      </p>
      <p>
        <strong>Who else?</strong> Oracle rents me the server and keeps the
        nightly copies, in Paris. Resend, a company in the United States, sends
        the email with your code, so it sees your address. I use nothing for
        adverts and sell nothing. The law calls the reason "contract": without
        this, your devices can't share a budget.
      </p>

      <h2>If you write to me</h2>`,
    ],
  ],
  'legal.html': [
    [
      `        <strong>The app and its demo:</strong> Vercel Inc., 440 N Barranca Ave
        #4133, Covina, CA 91723, United States.`,
      `        <strong>The app and its demo:</strong> Oracle France too, at the same
        address.`,
    ],
  ],
};

/** A page as it will be; `name` as in home-page/, such as ng/index.html. */
export function withSync(name, text) {
  let result = text;
  for (const [before, after] of CHANGES[name.replaceAll('\\', '/')] ?? []) {
    if (result.split(before).length !== 2) {
      throw new Error(`${name} no longer has this once: ${before.trim()}`);
    }
    result = result.replace(before, () => after);
  }
  return result.replaceAll(OLD_APP, NEW_APP);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = fileURLToPath(new URL('../../home-page', import.meta.url));
  const pages = Object.keys(CHANGES).map(name => {
    const file = join(folder, name);
    return [file, withSync(name, readFileSync(file, 'utf8'))];
  });
  for (const [file, text] of pages) writeFileSync(file, text);
  console.log(
    'Changed. Set "Last changed" in privacy.html to today, look at it, then publish.',
  );
}
