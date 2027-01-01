// GuapWise: the page where the user lets an AI in. Plain HTML from the
// server, without any script, so nothing on it can be tampered with.
import type { AiPermission } from '@actual-app/core/shared/guapwise-ai';

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
}

// The app's "Aubergine Gold" palette (desktop-client guapwise/tokens.ts)
const STYLE = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center;
  justify-content: center; padding: 24px 16px; background: #181020;
  color: #F5EEF6; font: 15px/1.5 'Inter Variable', Inter, system-ui, sans-serif; }
main { width: 100%; max-width: 440px; background: #221729;
  border: 1px solid #3E2E4A; border-radius: 16px; padding: 28px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, .35); }
header { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
header img { width: 40px; height: 40px; border-radius: 10px; }
header span { font-weight: 700; font-size: 17px; }
h1 { font-size: 21px; line-height: 1.3; margin: 0 0 8px; }
p { margin: 0 0 14px; color: #BBABC2; }
p b, li b { color: #F5EEF6; }
fieldset { border: 0; padding: 0; margin: 18px 0; }
legend { font-weight: 600; padding: 0; margin-bottom: 8px; }
.choice { display: flex; gap: 12px; padding: 12px 14px; margin-bottom: 8px;
  background: #2C1F35; border: 1px solid #3E2E4A; border-radius: 10px;
  cursor: pointer; }
.choice:has(input:checked) { border-color: #DDB02E; background: #3D2E1F; }
.choice input { accent-color: #DDB02E; margin: 4px 0 0; }
.choice small { display: block; color: #BBABC2; font-size: 13px; }
.choice.off { opacity: .55; cursor: default; }
label.field { display: block; font-weight: 600; margin-bottom: 6px; }
input[type=password] { width: 100%; padding: 11px 12px; font: inherit;
  color: #F5EEF6; background: #181020; border: 1px solid #3E2E4A;
  border-radius: 10px; }
:focus-visible { outline: 2px solid #DDB02E; outline-offset: 2px; }
.buttons { display: flex; gap: 10px; margin-top: 20px; }
button { flex: 1; padding: 11px 14px; font: inherit; font-weight: 600;
  border-radius: 10px; border: 1px solid #3E2E4A; background: #3A2A47;
  color: #F5EEF6; cursor: pointer; }
button.go { background: #DDB02E; border-color: #DDB02E; color: #2A1C00; }
.warn { background: #7A1E2B; color: #FFFFFF; padding: 10px 14px;
  border-radius: 10px; margin: 0 0 16px; }
.small { font-size: 13px; margin: 16px 0 0; }
`;

function layout(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · GuapWise</title>
<link rel="icon" href="/guapwise/icon-32.png?v=2">
<style>${STYLE}</style>
</head>
<body>
<main>
<header><img src="/guapwise/icon-192.png?v=2" alt=""><span>GuapWise</span></header>
${body}
</main>
</body>
</html>`;
}

export function messagePage(title: string, text: string): string {
  return layout(
    title,
    `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p>`,
  );
}

/** The app that asks to be let in, as the user should see it. */
export type AskingApp = {
  /** "Claude", "ChatGPT", or what the app calls itself. */
  name: string;
  /** Where the answer goes ("claude.ai", "this computer"). */
  host: string;
  isKnown: boolean;
};

function warning(app: AskingApp): string {
  return app.isKnown
    ? `<p>Only go on if you just started this yourself in ${escapeHtml(app.name)}.</p>`
    : `<p class="warn">GuapWise does not know this app. It calls itself "${escapeHtml(app.name)}" and sends you to <b>${escapeHtml(app.host)}</b>. Only go on if you just started this yourself.</p>`;
}

function hiddenFields(request: string): string {
  return `<input type="hidden" name="request" value="${escapeHtml(request)}">`;
}

/** Its own form: Enter in the password box presses a form's first button. */
function cancelForm(request: string): string {
  return `<form id="cancel" method="post" action="/ai/oauth/authorize">${hiddenFields(request)}</form>`;
}

export function signInPage(
  app: AskingApp,
  request: string,
  problem?: string,
): string {
  return layout(
    `Connect ${app.name}`,
    `<h1>Connect ${escapeHtml(app.name)} to your budget</h1>
${warning(app)}
${problem ? `<p class="warn" role="alert">${escapeHtml(problem)}</p>` : ''}
<p>Sign in with your GuapWise server password. ${escapeHtml(app.name)} never sees it.</p>
<form method="post" action="/ai/oauth/authorize">
${hiddenFields(request)}
<label class="field" for="password">Server password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
<div class="buttons">
<button form="cancel" name="answer" value="no">Cancel</button>
<button class="go" name="answer" value="sign-in">Sign in</button>
</div>
</form>
${cancelForm(request)}`,
  );
}

export type BudgetChoice = { id: string; name: string; isEncrypted: boolean };

const PERMISSIONS: Array<{
  value: AiPermission;
  title: string;
  text: string;
}> = [
  {
    value: 'look',
    title: 'Only look',
    text: 'See your accounts, budget, transactions, bills and outlook. Change nothing.',
  },
  {
    value: 'change',
    title: 'Look and change',
    text: 'Also sort and add transactions, move money, and manage targets, bills, categories, payees, rules and accounts. You can undo each change in GuapWise.',
  },
];

export function allowPage(
  app: AskingApp,
  request: string,
  budgets: BudgetChoice[],
): string {
  const usable = budgets.filter(budget => !budget.isEncrypted);
  const name = escapeHtml(app.name);
  if (usable.length === 0) {
    return messagePage(
      'No budget to connect',
      budgets.length > 0
        ? 'Your budgets are end-to-end encrypted, so this server cannot read them for an AI.'
        : 'There is no budget on this server yet. Open GuapWise, put your budget on the server, and try again.',
    );
  }
  return layout(
    `Connect ${app.name}`,
    `<h1>What may ${name} do?</h1>
${warning(app)}
<form method="post" action="/ai/oauth/authorize">
${hiddenFields(request)}
<fieldset><legend>Budget</legend>
${budgets
  .map(
    budget => `<label class="choice${budget.isEncrypted ? ' off' : ''}">
<input type="radio" name="budget" value="${escapeHtml(budget.id)}" required${budget.id === usable[0].id ? ' checked' : ''}${budget.isEncrypted ? ' disabled' : ''}>
<span>${escapeHtml(budget.name)}${budget.isEncrypted ? '<small>End-to-end encrypted: an AI cannot read it.</small>' : ''}</span></label>`,
  )
  .join('\n')}
</fieldset>
<fieldset><legend>Permission</legend>
${PERMISSIONS.map(
  ({ value, title, text }) => `<label class="choice">
<input type="radio" name="permission" value="${value}" required${value === 'look' ? ' checked' : ''}>
<span>${title}<small>${text}</small></span></label>`,
).join('\n')}
</fieldset>
<p>It can never touch your bank links, or delete an account, a category or the budget. Accounts you hide in Settings stay hidden.</p>
<div class="buttons">
<button form="cancel" name="answer" value="no">Cancel</button>
<button class="go" name="answer" value="yes">Allow</button>
</div>
<p class="small">What ${name} looks up is sent to the company behind it, under your agreement with them. You can disconnect it any time in GuapWise under Settings, Connect your AI. Your answer goes to <b>${escapeHtml(app.host)}</b>.</p>
</form>
${cancelForm(request)}`,
  );
}
