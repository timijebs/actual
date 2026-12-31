# GuapWise (a fork of Actual Budget)

GuapWise is Ibk's budgeting app: Actual Budget's engine with a YNAB-style
dark "Aubergine Gold" UI on top. TypeScript/React monorepo, Yarn 4, Node 22+.
This file is the map. `AGENTS.md` is Actual's upstream guide; read it only
for something not covered here. Ignore the upstream skills in `.claude/skills/`
(docs, release notes, VRT, proof videos): they are for actualbudget/actual.

## Rules (Ibk's, always)

- **Legal safety:** copy YNAB's layout and flow only. Never its name, logo,
  slogans, help text, icons, artwork or distinctive labels. Use GuapWise's own
  words: Unassigned (not Ready to Assign), Quick fill (Auto-Assign), Fund
  targets / Needs money (Underfunded), Pause (Snooze), Budget (Plan),
  Insights (Reflect), Buffer days (Age of money), Money moves (Recent moves),
  What my month costs (Cost to be me), Set aside for later months. Never write
  "YNAB" in the UI or in marketing ("alternative to YNAB" is fine elsewhere).
- **Never merge a PR** until Ibk says so. Every PR carries its Vercel preview link.
- Features are planned with Ibk (text or sketch) before building. Keep threads
  short, test the main flows, and take only a few key screenshots. One full
  end-to-end pass with varied data (demo + Ibk's import) before a PR is
  handed over for merge.
- UI taste: actions open as small anchored pop-ups (`GwPopover`), not
  full-screen modals; right-click menus wherever YNAB has them; breathing room
  inside boxes. Dark only. iPhone layout comes last.
- Code: new files are type-strict; user-facing text goes through `Trans`;
  financial numbers use `FinancialText`; colours come from `gw` in
  `guapwise/tokens.ts`, never literals elsewhere. React Compiler is on, so no
  manual `useMemo`/`useCallback`. Run yarn only from the repo root.
- Never create GitHub issues. Start GitHub comments with 🤖.

## Where things live

UI: `packages/desktop-client/src/components/guapwise/` (call it `gw/`). Engine:
`packages/loot-core/src/{shared,server}/guapwise-*.ts`.

| Feature                                  | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Budget screen (route `/budget`)          | `gw/PlanPage.tsx` wraps `components/budget`; `PlanHeader`, `PlanTable` (also Undo/Redo buttons), `FilterChips`, `planUtils.ts`, `ViewOptions`                                                                                                                                                                                                                                                                                                                                     |
| Selected-category pane, side cards       | `CategoryPane`, `SideCards` (What my month costs), `ManualAssign`, `MoveMoney`, `RecentMoves`, `HiddenCategories`, `NoteEditor`, `EditNameMenu`                                                                                                                                                                                                                                                                                                                                   |
| Targets                                  | `shared/guapwise-targets.ts` (rules + tests), `gw/TargetEditor`, `useTarget`, `useSnoozed`; scheduled bills in `server/budget/guapwise-scheduled-bills.ts`; prefs `guapwise-target-<categoryId>`                                                                                                                                                                                                                                                                                  |
| Quick fill                               | `server/budget/guapwise-auto-assign.ts` (handlers in `budget/app.ts`), `gw/AutoAssign`                                                                                                                                                                                                                                                                                                                                                                                            |
| Registers (account screens)              | `components/accounts/{Account,Header}.tsx`, `components/transactions/TransactionsTable.tsx`, `components/table.tsx` (selection, right-click), `gw/ViewOptions`, `NewTransactionFields`, `CategorySelect`                                                                                                                                                                                                                                                                          |
| Upcoming / scheduled                     | `useUpcoming`, `ScheduledTransactionPopover`, `RepeatPicker`, `hooks/usePreviewTransactions.ts`, `util/schedule-actions.ts`                                                                                                                                                                                                                                                                                                                                                       |
| Pay in N                                 | `shared/guapwise-pay-in-n.ts`, `server/schedules/guapwise-pay-in-n.ts`, `gw/PayInN`, `PayInNNote`                                                                                                                                                                                                                                                                                                                                                                                 |
| Refunds                                  | `shared/guapwise-refunds.ts`, `server/schedules/guapwise-refunds.ts`, `gw/Refunds`                                                                                                                                                                                                                                                                                                                                                                                                |
| Loans, account types                     | `gw/LoanPlanner`, `loanPlan.ts`, `accountTypes.ts`; pref `guapwise-account-type-<id>`                                                                                                                                                                                                                                                                                                                                                                                             |
| Live prices (holdings)                   | `shared/guapwise-holdings.ts`, `server/accounts/guapwise-holdings.ts`, `sync-server/src/app-prices.ts` (Yahoo route), `gw/Holdings`, `useHoldings`; pref `guapwise-holdings-<accountId>`                                                                                                                                                                                                                                                                                          |
| Bank sync, smart sorting                 | `hooks/useAutomaticBankSync.ts`; after each sync `server/accounts/guapwise-smart-sync.ts` pays bills, links transfers and fills categories (rules in `shared/guapwise-smart-sync.ts`)                                                                                                                                                                                                                                                                                             |
| Connect your AI (`/settings/ai`)         | Tools: `shared/guapwise-ai.ts`, `server/ai/*`; `/mcp` + sign-in page: `sync-server/src/app-ai/*`; the budget runs in a child process (`api/guapwise-ai-worker.ts`, built by `build:ai-worker` inside the sync-server build); UI `gw/ConnectAi*`                                                                                                                                                                                                                                   |
| Speed with years of data                 | `server/budget/guapwise-plan-cache.ts` (answers the Budget screen asks for repeatedly), `server/spreadsheet/guapwise-first-totals.ts` (balances wait until the screen is there), `server/accounts/guapwise-match-candidates.ts` (bank import matching), `gw/FitText` (phone amounts measured together)                                                                                                                                                                            |
| Signed-in devices, bank permission       | `sync-server/src/{app-devices,util/devices}.ts`, `gw/SignedInDevices`; a device signed out elsewhere: `signedOutElsewhere` in `users/usersSlice.ts`. Unlinking ends the permission at Enable Banking once no budget uses it: `sync-server/src/app-enablebanking/bank-access.ts`, `server/accounts/guapwise-bank-access.ts`. New server tables go in `sync-server/src/guapwise-tables.ts`, NOT in a migration: an older build refuses to start after one, so going back would fail |
| Two devices at once                      | `server/guapwise-shared-id.ts`: whatever the app adds by itself (bank payments, bank file lines, automatic bills, transfer halves, new payees) gets the same id on every device; `useBudgetSync` in `hooks/useAutomaticBankSync.ts` syncs every 30 s while visible and on reconnect                                                                                                                                                                                               |
| Global undo/redo                         | `#undo` + `loot-core/src/platform/client/undo/index.ts` (history 100000, jumps to the screen of the change); the note is `gw/UndoNote` + `server/guapwise-undo-note.ts`                                                                                                                                                                                                                                                                                                           |
| Insights (route `/reports`)              | `gw/reflect/*` (`reflectData.ts` = maths), mounted in `reports/ReportRouter.tsx`                                                                                                                                                                                                                                                                                                                                                                                                  |
| Theme, logo                              | `gw/tokens.ts` (`gw` palette), `GuapwiseThemeStyle`; logo = `gw/logo.svg` (after a swap run `scripts/guapwise/make-icons.mjs`); feature flag defaults in `hooks/useFeatureFlag.ts`                                                                                                                                                                                                                                                                                                |
| Sidebar, settings                        | `components/sidebar/redesign/*` (the old sidebar files are unused), `settings/SidebarSettings.tsx`; pref `guapwise-sidebar-<screen>`                                                                                                                                                                                                                                                                                                                                              |
| Pop-ups                                  | `gw/GwPopover.tsx`, `POP_UP_MODALS` in `components/common/Modal.tsx`                                                                                                                                                                                                                                                                                                                                                                                                              |
| YNAB import                              | `server/importers/ynab5.ts`, `ynab5-targets.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Import by token, install guide           | `shared/guapwise-token-import.ts`, `server/importers/guapwise-old-app.ts` (+ `sync-server/src/app-import-proxy.ts`), `gw/ImportFromToken`; `gw/InstallGuide`, `InstallBanner`, `installDevice.ts`, `installPrompt.ts` (`/settings/install`)                                                                                                                                                                                                                                       |
| First steps of a new budget, file import | `gw/starterSetup.ts` + `server/budgetfiles` (`guapwise-starter.ts`: 3 groups, 12 categories), `KeepBalanceOption` + `server/accounts/guapwise-starting-balance.ts` (older payments do not change the typed balance), `modals/ImportTransactionsModal/utils.ts` (guesses date order, separator, columns), `gw/EmptyRegister` (what an empty account says)                                                                                                                          |
| Backup folder (browser)                  | `gw/backupFolder.ts` (names, tidy-up, reminder rules + tests), `backupRunner.ts` (File System Access writes, `export-budget`), `backupStore.ts` (device-only state in localStorage, folder handle in IndexedDB), `useBackupKeeper.ts` (daily check while open), `BackupSettings` (Settings, General, Data), `BackupBanner`; guide `backups`                                                                                                                                       |
| Guides, guided first month (`/guides`)   | `gw/guides/*`: texts in `texts/` (`everyday.tsx`: rules, payees, reconciling, bank files, cards, own server), `words.ts`, `stuck.ts`, "Show me" steps in `showMe.ts` (each points at a `data-guide` mark in the screens; a test fails when a mark is gone), `guidesForScreen.ts` (Help button), `firstMonth.ts` (rules + tests). When a feature changes, change its guide too                                                                                                     |
| Rules, payees                            | `gw/SimpleRuleForm` (the plain form) inside `gw/RuleForm` (switches to `rules/RuleEditor`); `shared/guapwise-simple-rules.ts` decides what fits the plain form, anything else opens in the full editor untouched; `server/rules/guapwise-rule-payments.ts` finds and changes past payments. Merging payees, laptop and phone: `modals/ConfirmPayeesMergeModal` + `payees-merge` (`rememberNames`)                                                                                 |
| Bank file import on the phone            | Account sheet (`modals/AccountMenuModal`, `mobile/accounts/AccountPage`) opens the same `modals/ImportTransactionsModal`; on narrow screens it shows `gw/mobile/ImportPreview` (a card per payment, options folded away). A file's saved columns and separator only count when they fit it                                                                                                                                                                                        |

Server handlers are named `guapwise/...` (`schedules/app.ts`, `budget/app.ts`).
Settings live in synced prefs (`guapwise-*` keys, typed in `types/prefs.ts`).

## Run it and look at it (about 1 minute, verified)

```bash
yarn install                                  # once, about 1 minute
yarn build:browser --skip-translations        # about 45 s; same build Vercel makes
PORT=3001 node packages/desktop-client/bin/serve-build.mjs &
node scripts/guapwise/load-budget.mjs demo shot.png          # demo budget
node scripts/guapwise/load-budget.mjs ynab \
  /mnt/project-files/actual-setup/data/ynab-export-2026-12-05.json shot.png   # Ibk's real data
```

A made-up budget with years of data, for anything that could be slow:
`node scripts/guapwise/make-big-budget.mjs big.json 10` (years), then load it
with `load-budget.mjs ynab big.json shot.png`.

For your own checks, `import { openBudget } from './scripts/guapwise/load-budget.mjs'`
gives a Playwright `page` already on `/budget`. Rebuild after code changes
(`yarn start` is the Vite dev server on :3001 but can run out of resources in
the cloud container). Ibk's YNAB export is a real budget: demo data is the
second opinion (add targets and schedules to it as needed). The container
cannot open `*.vercel.app`; look at the app locally instead.

## Checks (the PR workflow runs the same three)

```bash
yarn lint:fix                  # 10 s (oxfmt + oxlint)
yarn typecheck                 # about 70 s
yarn workspace @actual-app/web run test src/components/guapwise     # UI unit tests, seconds
yarn workspace @actual-app/core run test:node src/shared/guapwise-targets.test.ts   # one engine file
yarn test                      # everything, about 4 min: only when asked
```

`.github/workflows/guapwise-checks.yml` runs lint, types and the unit tests of
the touched packages on every PR (free runner). Read its result instead of
re-running everything. Only `build-my-server.yml` (master) and that workflow
are meant to be active; upstream workflows need depot runners that don't exist
here and spam failure emails, so don't re-enable or add any.

## Server and going live

Ibk's real server (Oracle, backups nightly; its address is in project memory,
not here: this repo is public)
runs `ghcr.io/timijebs/actual-server:live`. Merging only builds `:latest` and
`:<7-letter commit>` (`build-my-server.yml`); it never changes the server. To
put a build live, run the **Go live on my server** workflow
(`go-live.yml`, input `latest` or an older commit code to go back). The server
checks the `:live` label every 5 minutes, backs up, and restarts on the new
image. Run it only when Ibk says so, never after a merge by default.

## Pull requests

- Branch from `master`, open a **draft** PR, mark ready when done.
- Body: start with the attribution lines the session gives you, then the
  headings of `.github/PULL_REQUEST_TEMPLATE.md`. Leave "Human Summary" empty
  and every Checklist box unchecked. Put the **Preview link** first under
  Description, then keep Description + Testing under 150 words. No release
  notes (`upcoming-release-notes/`) for GuapWise PRs.
- Preview URL: `https://guapwise-git-<branch>-ibks-projects-93aba98c.vercel.app`
  with `/` in the branch turned into `-`. Long branches are cut and get a
  hash (e.g. `guapwise-git-claude-project-threa-0a05e5-...`), so for those read
  the real URL from Vercel (team `team_aKDEmXDv5oWUzrMcysTX6h2l`, project
  `prj_aj9R5cALBvDJW4bADqO5LA7XWiTG`, `list_deployments` with the branch).
- Squash merge only, when Ibk says so.
