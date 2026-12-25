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

| Module | Role | Native module to install |
| --- | --- | --- |
| `@c975l/app-payment/purchase` | Prices, purchases, restoration and purchases left unfinished | `expo-iap` |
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

export const { storePrices, buy, restoreAll, resumePurchases } = createPurchases({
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

## Development

```bash
npm install
npm run qa
```

`qa` runs the dependency audit, the lint, the types, the tests with their coverage and the build, as GitHub does on each push; each step also runs alone (`npm run lint`, `types`, `test`, `coverage`, `build`).

The package ships compiled JavaScript with its types, as Node does not run TypeScript from `node_modules`. To try a version in an app before it is published, run `npm pack`, then `npm install --no-save` with the archive in the app.

## License

[MIT](LICENSE)
