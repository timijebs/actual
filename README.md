<p align="center">
  <a href="https://guapwise.eu"><img src="home-page/pictures/logo.svg" width="96" alt="" /></a>
</p>

# GuapWise

**Your bank balance isn't what you can spend.** GuapWise is a free zero-based budgeting app: every bill, trip and dinner gets its share, until there is nothing left to hand out.

[Try the demo](https://app.guapwise.eu/?demo) (no sign-up, a short guide shows you around) · [Start your own budget](https://app.guapwise.eu/) · [guapwise.eu](https://guapwise.eu) · [For Nigeria](https://guapwise.eu/ng/) · [Compared with YNAB](https://guapwise.eu/compare/)

![The GuapWise budget on a laptop](home-page/pictures/budget.webp)

## What it does

- **A budget by category**, with targets that bend: every two weeks, by a date, or up to a limit
- **Forecast**: try next month before it happens, without touching the real budget
- **A calendar of bills and pay**, with what is left each evening
- **Pay in 3 or 4**: every instalment you still owe, with its date
- **Investments**: say what you own, and the account follows its price, with the rise or fall of the day
- **Several currencies in one budget**, each payment at its own day's rate
- **Loans, refunds, shared bills**, and undo for every change
- **Guides in the app** that point at the right button on your own screen

## Two ways to run it

|                                       | In your browser     | On your own server       |
| ------------------------------------- | ------------------- | ------------------------ |
| Price                                 | Free                | Free app, your server    |
| Where the budget lives                | On your device only | On a server you run      |
| Laptop and phone share it             | No                  | Yes                      |
| Payments                              | Typed, or bank file | Also from European banks |
| Your own Claude or ChatGPT can use it | No                  | Yes                      |
| Prices of shares, funds and coins     | Typed by you        | Live                     |

The server guide starts from nothing: [Set up your own GuapWise server](docs/guapwise/own-server-guide.md).

## Your own AI

On your own server you can link the AI you already use and ask it about your budget, or hand it a photo of a receipt. Let it, and it also sorts your payments, adds your bills and tidies your categories. It can only look until you allow changes, it asks before it removes or closes anything, you can hide accounts from it, and every change it makes has its own undo. Details are in the [server guide](docs/guapwise/own-server-guide.md#part-6-link-your-own-ai-optional).

## Work on it

Node 22 and Yarn 4.

```bash
yarn install
yarn build:browser --skip-translations
PORT=3001 node packages/desktop-client/bin/serve-build.mjs
```

[CLAUDE.md](CLAUDE.md) is the map of the code.

It is early and made by one person. Tell me what breaks: [hello@guapwise.eu](mailto:hello@guapwise.eu).

## Built on Actual Budget

GuapWise is a fork of [Actual Budget](https://github.com/actualbudget/actual), whose engine does the hard part. Thank you to everyone who made it. GuapWise is not affiliated with Actual. Both are under the [MIT licence](LICENSE.txt); the GuapWise name and logo are not part of it.
