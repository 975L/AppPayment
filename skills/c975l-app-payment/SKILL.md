---
name: c975l-app-payment
description: "Use this skill when working on purchases or subscriptions in an Expo / React Native app that installs @c975l/app-payment. Covers the prices of Google Play and the App Store, the purchase, the proof checked by the site, the restoration, the purchases left unfinished, the subscriptions managed, and the stub of the phone's store for the tests. Trigger on any import of @c975l/app-payment or of expo-iap, or before writing a purchase in the app."
---

# c975L AppPayment

> The purchases of the c975L mobile apps: the phone's store takes the money, the site checks the proof and gives, and only then is the transaction finished. The app keeps its products, the routes of its site, its rules and its words.

**Package:** `@c975l/app-payment` · **Site side:** any site handing a token for the account and checking a proof with the store, such as one running [PaymentBundle](https://github.com/975L/PaymentBundle)

**Key source paths** (relative to the root of the repository; the package ships them compiled, in `dist/`, with their types):
`src/purchase.ts`, `testing/index.ts`, `testing/stubs/expo-iap.ts`

**Related documentation:** this package's `README.md` is the reference.

**Related skills:** `c975l-app-core` in `@c975l/app-core`, for the session, the account and the test tools.

## What the app does, what the package does

- The app calls `createPurchases()` once, in its own purchase module, and its screens import what it returns: `storePrices()`, `buy()`, `restoreAll()`, `resumePurchases()`, `manageSubscriptions()`.
- The app says how each product is sold (`kindOf`), who may buy (`buyer`), and talks to its site (`token`, `prove`).
- The package talks to the store, waits for its answer, sends the proof, and finishes the transaction.

## Rules an agent must keep

- The site decides: `prove` answers `bought` only when the site said it gave the product. Any other answer leaves the transaction unfinished, and the store refunds it or offers it again.
- Never finish a transaction in the app, nor call `expo-iap` beside the package: two listeners would answer the same purchase.
- Never open a product on the phone's word: read again what the account owns, in `onGiven`.
- Let `token` and `prove` throw when the site is out of reach: the package reads it as `unavailable`.
- Return `null` from `kindOf` for an unknown product: it is then neither sold nor sent to the site.
- Answer true from `consumable` for a product bought several times, and declare it so at the store too: finished as kept for good, Google would not sell it again. The stores never restore one, the site keeps what it gave. The same proof may be sent again: the site gives each transaction once, and still answers it as given.
- Show the price given by `storePrices()`, never one written in the app: the store sets the currency. A product missing from the answer is not on sale yet.
- Call `resumePurchases()` at launch and after a sign-in: a purchase paid while the site was down is given then.
- Offer `restoreAll()` on the screen of the purchases, as Apple requires; `-1` means nobody could be asked, `0` that there was nothing to give.
- Send to the store's page of a subscription by `manageSubscriptions()`, never `Linking.openURL()`: on an iPhone, Apple's sheet shows it over the app. Read the subscription again once it settles, and when the app comes back to the front: a page opened in the store settles at once.
- Treat `pending` as neither bought nor failed: a payment awaiting its approval comes back later through the listener.
- Name the app's own refusals by the type, `createPurchases<"parent">()`, rather than reusing `failed`.
- In an app made for children, the parental gate comes before `buy()`.
- `expo-iap` is a native module: the app has to be built again after installing it.

## Tests

- Spread `stubs` in the `installStubs()` of `@c975l/app-core/testing`, then play the store with `iap` and empty it with `resetStore()` before each test:

```ts
import { iap, resetStore } from "@c975l/app-payment/testing/stubs/expo-iap";
```

- Test each ending the app shows: bought, pending, cancelled, refused, and the site out of reach.

## Never do

- Edit `node_modules/@c975l/app-payment/`: correct the package, publish it, then update the app.
- Name in the app's `package.json` a version npm does not serve yet.
