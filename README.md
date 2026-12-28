# AppPayment

[![GitHub](https://img.shields.io/github/license/975L/AppPayment)](https://github.com/975L/AppPayment/blob/main/LICENSE)
[![npm version](https://img.shields.io/npm/v/@c975l/app-payment)](https://www.npmjs.com/package/@c975l/app-payment)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/975L/AppPayment/badge)](https://scorecard.dev/viewer/?uri=github.com/975L/AppPayment)
[![Codacy Grade](https://app.codacy.com/project/badge/Grade/5166e8d026784dc480d9875b2d4e4a7e)](https://app.codacy.com/gh/975L/AppPayment/dashboard)
[![Codacy Coverage](https://app.codacy.com/project/badge/Coverage/5166e8d026784dc480d9875b2d4e4a7e)](https://app.codacy.com/gh/975L/AppPayment/dashboard)

<p align="center"><img src="https://raw.githubusercontent.com/975L/AppPayment/main/.github/images/AppPayment.png" alt="AppPayment" width="640"></p>

**The purchases of the c975L mobile apps, built with Expo and React Native.**

> **TL;DR** — AppPayment sells the products and subscriptions of Google Play and the App Store: their prices, the purchase, its restoration, and the ones an app closed too early left behind. A transaction is finished at the store only once your site has taken it, so nobody pays for nothing. The app keeps its products, the routes of its site, its rules and its words.

## What you get

- The products and subscriptions of Google Play and the App Store sold by the same code
- Prices as the store writes them, in the buyer's currency
- Nobody pays for nothing: a transaction is finished only once your site has given the product
- Packs bought again each time they are used up
- Purchases restored on a new phone
- Purchases cut short by a closed app or a site down given at the next launch
- A subscription changed or stopped without leaving the app, on an iPhone
- A store played by your tests, without a phone

## Quick start

```bash
npm install @c975l/app-payment
npx expo install expo-iap
```

Then follow the full [installation](#installation) section below.

## For AI agents

- **Skills**, read straight from `node_modules/@c975l/app-payment/skills/` by a coding agent (see [AI agent skills](#ai-agent-skills)):
  - [c975l-app-payment](skills/c975l-app-payment/SKILL.md) — the purchase from its price to its proof, as named in the sources, and the mistakes an agent makes about finishing, restoring and testing it

## Reference

> **For developers** — `createPurchases()` takes the app's products and the routes of its site, and returns `storePrices()`, `buy()`, `restoreAll()`, `resumePurchases()` and `manageSubscriptions()`. The site decides: only `bought`, answered by `prove` once the proof was checked, finishes the transaction at the store.

### Contents

- **Setup** — [modules](#modules) · [installation](#installation)
- **Using it** — [purchases](#purchases) · [what it returns](#what-it-returns)
- **Quality** — [tests](#tests) · [AI agent skills](#ai-agent-skills) · [development](#development) · [license](#license)

> [!TIP]
> If this package **helps you save development time**:
>
> - [**star** it on GitHub](https://github.com/975L/AppPayment) — helps others find it
> - [**open an issue**](https://github.com/975L/AppPayment/issues/new) to share how you use it — genuinely useful feedback
>
> And if you'd like to support the work directly, the **Sponsor** button at the top of the GitHub page is there for that. Thank you!

---

## Modules

| Module | Role | Native module to install |
| --- | --- | --- |
| `@c975l/app-payment/purchase` | Prices, purchases, restoration, purchases left unfinished and subscriptions managed | `expo-iap` |
| `@c975l/app-payment/testing` | Stub of the phone's store, for `node --test` | none |

## Installation

```bash
npm install @c975l/app-payment
npx expo install expo-iap
```

`expo-iap` is a native module: the app has to be built again, an update over the air is not enough.

## Purchases

Each app builds its own, once. The site is any that hands a token for the account and checks a proof with the store, such as one running [PaymentBundle](https://github.com/975L/PaymentBundle):

```ts
import { createPurchases } from "@c975l/app-payment/purchase";

import { call, currentSession } from "./session";

export const { storePrices, buy, manageSubscriptions, restoreAll, resumePurchases } = createPurchases({
  kindOf: (productId) => (productId.startsWith("item.") ? "in-app" : productId.startsWith("sub.") ? "subs" : null),
  buyer: async () => null !== (await currentSession()),
  token: async () => {
    const response = await call("/purchase/token", "POST", {});

    return response.ok ? { token: (await response.json()).token } : { refused: "unavailable" };
  },
  prove: async (proof, { store }) => {
    const response = await call(`/purchase/${store}`, "POST", proof);
    if (!response.ok) {
      return 503 === response.status ? "unavailable" : "failed";
    }

    return true === (await response.json()).delivered ? "bought" : "pending";
  },
});
```

- `kindOf` says how a product is sold, `in-app` once or `subs` by subscription; `null` for one that is not the app's, never sold nor sent to the site
- `consumable` answers true for a product bought again each time it is used up, such as a pack; without it, every product is kept for good, and a subscription is never one. The store must hold the product as such, and the site give each transaction once: a proof may be sent again
- `buyer` says whether the phone is connected to an account that may buy
- `token` gives the token tying the purchase to that account, or `{ refused }` with the reason
- `prove` sends the proof to the site and says how the purchase ended. **Only `bought` finishes the transaction**: anything else leaves it to the store, which refunds it or offers it again
- `onGiven` reads again what the purchase opened, once for several purchases
- `owned` says how the purchase of a product already owned ends, from what its restoration gave; by default `bought` when it gave something, `failed` otherwise
- `resumeAll` answers true to send again all that Google holds, and not the unfinished purchases alone

A `token` or a `prove` that throws means the site is out of reach.

### What it returns

- `storePrices(productIds)`: the prices as the store writes them, by product id, without those it does not sell yet
- `buy(productId)`: how the purchase ended, `bought`, `pending`, `cancelled`, `account`, `unavailable` or `failed`; a second argument replaces `token` for this purchase
- `restoreAll()`: how many purchases the site gave, `-1` when the store or the site could not be asked
- `resumePurchases()`: to call at launch and after a sign-in, does its work once a run
- `manageSubscriptions(url)`: where the buyer changes or stops a subscription, from the address of its store given by the site; Apple's own sheet over the app on an iPhone, that page otherwise. It settles once the sheet is closed, read the subscription again then; a page settles as soon as it opens, read it again when the app comes back to the front
- `report(purchase)`: sends one purchase of `expo-iap` to the site

An app adds its own refusals by naming them: `createPurchases<"parent">({ … })` lets `token`, `prove` and `owned` answer `parent`, and `buy()` return it.

## Tests

Spread `stubs` in the `installStubs()` of [AppCore](https://github.com/975L/AppCore), in the file given to `--import`:

```ts
import { installStubs } from "@c975l/app-core/testing";
import { stubs } from "@c975l/app-payment/testing";

installStubs({ ...stubs });
```

A test then plays the store:

```ts
import { iap, resetStore } from "@c975l/app-payment/testing/stubs/expo-iap";

iap.products = [{ id: "item.1", displayPrice: "1,99 €" }];
iap.next = { purchase: { id: "1", productId: "item.1", purchaseState: "purchased", purchaseToken: "token-1" } };
```

## AI agent skills

The package ships a skill of its own, `skills/c975l-app-payment/SKILL.md`, written for the coding agent of the app installing this package rather than for someone modifying it. Point your agent at it:

```text
node_modules/@c975l/app-payment/skills/
```

It holds what an agent gets wrong when left to its own habits — that only the site's word finishes a transaction, that a product is never opened on the phone's word, that the price comes from the store, and that a pending payment is neither bought nor failed.

Nothing is copied into your project: the file follows the package at each `npm update`. A user of Claude Code wanting it to load by itself symlinks it into their own skills directory:

```bash
ln -s ../../node_modules/@c975l/app-payment/skills/c975l-app-payment .claude/skills/c975l-app-payment
```

`tests/skills.test.ts` keeps the file and this README honest: every module, export, function and path they quote is checked against the sources.

## Development

```bash
npm install
npm run qa
```

`qa` runs, in order, as GitHub does on each push:

| Script | Checks |
| --- | --- |
| `audit-deps` | Known vulnerabilities of the dependencies |
| `format` | Prettier; `format-fix` rewrites the files |
| `lint` | ESLint: Yoda conditions, complexity, length of the functions |
| `lint-types` | ESLint with the types: unsafe values, forgotten promises, conditions that never change |
| `types` | TypeScript, in strict mode |
| `coverage` | The tests, with their coverage thresholds |
| `build` | The compiled package, in `dist/` |
| `pack-check` | publint: the published archive and its exports |

The package ships compiled JavaScript with its types, as Node does not run TypeScript from `node_modules`. To try a version in an app before it is published, run `npm pack`, then `npm install --no-save` with the archive in the app.

## License

[MIT](LICENSE)
