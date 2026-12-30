/*
 * (c) 2026: 975L <contact@975l.com>
 * (c) 2026: Laurent Marquet <laurent.marquet@laposte.net>
 *
 * This source file is subject to the MIT license that is bundled
 * with this source code in the file LICENSE.
 */

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { Linking, openedUrls, Platform } from "@c975l/app-core/testing/stubs/react-native";

import { createPurchases, type Ended, type Proof, type PurchaseOptions } from "../src/purchase.ts";
import { iap, resetStore } from "../testing/stubs/expo-iap.ts";

type Refusal = "elsewhere";
type Options = PurchaseOptions<Refusal>;

const bought = (productId = "item.1", id = "GPA.1") => ({ id, productId, purchaseState: "purchased", purchaseToken: `token-${id}` });
const subscription = { id: "sub.1", displayPrice: "4,99 €", subscriptionOffers: [{ offerTokenAndroid: "offer-1" }] };

// The proofs the site was sent, and how often the app read again
let proofs: { proof: Proof; store: string; kind: string }[] = [];
let refreshed = 0;

// An app selling items once and subscriptions, its site giving all it is asked for
const app = (options: Partial<Options> = {}) =>
  createPurchases<Refusal>({
    kindOf: (id) => (id.startsWith("item.") ? "in-app" : id.startsWith("sub.") ? "subs" : null),
    buyer: async () => true,
    token: async () => ({ token: "account-1" }),
    prove: async (proof, sent) => {
      proofs.push({ proof, ...sent });

      return "bought";
    },
    onGiven: async () => {
      refreshed += 1;
    },
    ...options,
  });

// A purchase as the store hands it, only the fields the package reads
const report = (purchases: ReturnType<typeof app>, purchase: object) =>
  purchases.report(purchase as Parameters<typeof purchases.report>[0]);

// A site out of reach
const down = async () => {
  throw new Error("No network");
};

beforeEach(() => {
  resetStore();
  Platform.OS = "android";
  proofs = [];
  refreshed = 0;
  openedUrls.length = 0;
});

// The purchase is tied to the account, checked by the site, finished, then read again
test("buys an item under the account's token", async () => {
  iap.next = { purchase: bought() };

  assert.equal(await app().buy("item.1"), "bought");
  assert.deepEqual(iap.requests, [
    {
      request: { apple: { sku: "item.1", appAccountToken: "account-1" }, google: { skus: ["item.1"], obfuscatedAccountId: "account-1" } },
      type: "in-app",
    },
  ]);
  assert.deepEqual(proofs, [{ proof: { productId: "item.1", purchaseToken: "token-GPA.1" }, store: "google", kind: "in-app" }]);
  assert.deepEqual(iap.finished, ["GPA.1"]);
  assert.equal(refreshed, 1);
});

// Google sells a subscription by the offer token read with its price
test("subscribes by Google's offer", async () => {
  iap.products = [subscription];
  iap.next = { purchase: bought("sub.1") };

  assert.equal(await app().buy("sub.1"), "bought");
  assert.deepEqual(iap.requests, [
    {
      request: {
        apple: { sku: "sub.1", appAccountToken: "account-1" },
        google: { skus: ["sub.1"], obfuscatedAccountId: "account-1", subscriptionOffers: [{ sku: "sub.1", offerToken: "offer-1" }] },
      },
      type: "subs",
    },
  ]);
  assert.equal(proofs[0].kind, "subs");

  resetStore();
  assert.equal(await app().buy("sub.1"), "unavailable");
  assert.deepEqual(iap.requests, []);
});

// On an iPhone the proof is Apple's transaction, and no offer is needed
test("subscribes through Apple on an iPhone", async () => {
  Platform.OS = "ios";
  iap.next = { purchase: bought("sub.1", "2000001") };

  assert.equal(await app().buy("sub.1"), "bought");
  assert.deepEqual(proofs, [{ proof: { transactionId: "2000001" }, store: "apple", kind: "subs" }]);
});

// Nothing is asked of the store without a buyer, a token, or a product of the app
test("asks nothing of the store it should not", async () => {
  assert.equal(await app({ buyer: async () => false }).buy("item.1"), "account");
  assert.equal(await app().buy("other.1"), "failed");
  assert.equal(await app({ token: async () => ({ refused: "elsewhere" }) }).buy("item.1"), "elsewhere");
  assert.equal(await app({ token: down }).buy("item.1"), "unavailable");
  assert.equal(await app().buy("item.1", async () => ({ refused: "account" })), "account");
  assert.deepEqual(iap.requests, []);
});

// A transaction is finished only once the site took it, or the buyer would have paid for nothing
test("finishes only what the site gave", async () => {
  for (const outcome of ["pending", "account", "unavailable", "failed", "elsewhere"] as const) {
    assert.equal(await report(app({ prove: async () => outcome }), bought()), outcome);
  }
  assert.equal(await report(app({ prove: down }), bought()), "unavailable");
  assert.equal(await report(app(), { ...bought(), purchaseState: "pending" }), "pending");
  assert.equal(await report(app(), bought("other.1")), "failed");
  assert.deepEqual(proofs, []);
  assert.deepEqual(iap.finished, []);
  assert.equal(refreshed, 0);
});

// A pack is finished as used up, so that the store sells it again; anything else is kept for good
test("uses up what is bought again", async () => {
  const purchases = app({ consumable: (id) => "item.pack" === id });
  assert.equal(await report(purchases, bought("item.pack", "GPA.1")), "bought");
  assert.equal(await report(purchases, bought("item.1", "GPA.2")), "bought");
  assert.equal(await report(app(), bought("item.pack", "GPA.3")), "bought");

  assert.deepEqual(iap.finished, ["GPA.1", "GPA.2", "GPA.3"]);
  assert.deepEqual(iap.consumed, ["GPA.1"]);
});

// Google refuses to use up a subscription, whatever the app answers
test("never uses up a subscription", async () => {
  assert.equal(await report(app({ consumable: () => true }), bought("sub.1")), "bought");

  assert.deepEqual(iap.finished, ["GPA.1"]);
  assert.deepEqual(iap.consumed, []);
});

// What the app reads again failing takes nothing back from a purchase given
test("keeps a purchase given when reading again fails", async () => {
  assert.equal(await report(app({ onGiven: down }), bought()), "bought");
  assert.equal(await report(app({ onGiven: undefined }), bought()), "bought");
  assert.deepEqual(iap.finished, ["GPA.1", "GPA.1"]);
});

// The buyer closing the store's sheet, or the store failing
test("says how a purchase did not happen", async () => {
  const purchases = app();
  for (const [next, outcome] of [
    [{ error: "user-cancelled" }, "cancelled"],
    [{ error: "service-error" }, "failed"],
    [{ thrown: "user-cancelled" }, "cancelled"],
    [{ thrown: "service-error" }, "failed"],
  ] as const) {
    iap.next = next;
    assert.equal(await purchases.buy("item.1"), outcome);
  }
});

// A second purchase of a product lets the first go, and an error naming no product ends them all
test("answers each purchase once", async () => {
  const purchases = app();
  const first = purchases.buy("item.1");
  await new Promise((resolve) => setTimeout(resolve, 0));
  const second = purchases.buy("item.1");
  assert.equal(await first, "cancelled");

  await new Promise((resolve) => setTimeout(resolve, 0));
  iap.failed.forEach((listener) => listener({ code: "service-error" }));
  assert.equal(await second, "failed");
});

// The store out of reach is asked again the next time, listened to once
test("connects again after a failure", async () => {
  const purchases = app();
  iap.connected = false;
  assert.equal(await purchases.buy("item.1"), "unavailable");
  assert.equal(await purchases.restoreAll(), -1);
  assert.deepEqual(await purchases.storePrices(["item.1"]), {});

  iap.connected = true;
  iap.next = { purchase: bought() };
  assert.equal(await purchases.buy("item.1"), "bought");
  assert.equal(await purchases.buy("item.1"), "bought");
  assert.equal(iap.updated.length, 1);
});

// A product already owned is restored rather than bought twice, the app saying what a restoration giving nothing means
test("restores what is already owned", async () => {
  iap.next = { thrown: "already-owned" };
  iap.held = [bought()];
  assert.equal(await app().buy("item.1"), "bought");

  iap.held = [];
  assert.equal(await app().buy("item.1"), "failed");
  assert.equal(await app({ owned: (restored) => (0 === restored ? "elsewhere" : "bought") }).buy("item.1"), "elsewhere");
});

// Restoring sends the app's products alone, reads again once, and tells nothing given from nobody to ask
test("restores the purchases of the store account", async () => {
  iap.held = [bought(), bought("other.1", "GPA.2"), bought("sub.1", "GPA.3")];

  assert.equal(await app().restoreAll(), 2);
  assert.equal(refreshed, 1);
  assert.equal(await app({ prove: async () => "failed" }).restoreAll(), 0);
  assert.equal(await app({ prove: down }).restoreAll(), -1);
  assert.equal(await app({ buyer: async () => false }).restoreAll(), -1);
});

// Once a run, Google's unacknowledged purchases are sent again, all of them when the app asks for it
test("resumes the purchases left unfinished, once", async () => {
  iap.held = [bought(), { ...bought("sub.1", "GPA.2"), isAcknowledgedAndroid: true }];
  const purchases = app();
  await purchases.resumePurchases();
  await purchases.resumePurchases();
  assert.deepEqual(iap.finished, ["GPA.1"]);

  await app({ resumeAll: async () => true }).resumePurchases();
  assert.deepEqual(iap.finished, ["GPA.1", "GPA.1", "GPA.2"]);
});

// Apple replays them through the listener by itself, once the store is connected
test("leaves Apple to replay its purchases", async () => {
  Platform.OS = "ios";
  iap.held = [bought()];
  await app().resumePurchases();
  assert.deepEqual(proofs, []);

  iap.updated.forEach((listener) => listener(bought()));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(iap.finished, ["GPA.1"]);
});

// Prices come as the store writes them, what it does not sell or the app does not own left out
test("reads the store's prices", async () => {
  iap.products = [{ id: "item.1", displayPrice: "1,99 €" }, subscription, { id: "other.1", displayPrice: "9,99 €" }];

  assert.deepEqual(await app().storePrices(["item.1", "item.2", "sub.1", "other.1"]), { "item.1": "1,99 €", "sub.1": "4,99 €" });
  assert.deepEqual(await app().storePrices([]), {});
});

// An app naming no refusal of its own gets the package's ends alone, which its screens list one by one
test("adds no end an app did not name", async () => {
  const purchases = createPurchases({
    kindOf: () => "in-app",
    buyer: async () => true,
    token: async () => ({ refused: "account" }),
    prove: async (proof) => ("transactionId" in proof ? "bought" : "failed"),
  });
  const outcome: Ended = await purchases.buy("item.1");

  assert.equal(outcome, "account");
});

// A subscription paid on the other store is not in the sheet of this phone
test("manages a subscription in Apple's sheet, or on the page of its store", async () => {
  const applePage = "https://apps.apple.com/account/subscriptions";
  const googlePage = "https://play.google.com/store/account/subscriptions?sku=sub.1";
  const { manageSubscriptions } = app();

  await manageSubscriptions(googlePage);
  assert.deepEqual([iap.managed, openedUrls], [0, [googlePage]]);

  Platform.OS = "ios";
  await manageSubscriptions(applePage);
  assert.deepEqual([iap.managed, openedUrls], [1, [googlePage]]);

  await manageSubscriptions(googlePage);
  assert.deepEqual([iap.managed, openedUrls], [1, [googlePage, googlePage]]);

  iap.sheet = false;
  await manageSubscriptions(applePage);
  assert.deepEqual([iap.managed, openedUrls], [1, [googlePage, googlePage, applePage]]);
});

test("opens the page of the subscription when the store cannot be reached", async () => {
  const applePage = "https://apps.apple.com/account/subscriptions";
  Platform.OS = "ios";
  iap.connected = false;
  await app().manageSubscriptions(applePage);
  assert.deepEqual([iap.managed, openedUrls], [0, [applePage]]);
});

// Only the origin tells Apple's store, not how the address begins
test("shows no sheet for an address that is not Apple's", async () => {
  const urls = ["https://apps.apple.com.example.com/account", "not an address"];
  Platform.OS = "ios";
  for (const url of urls) {
    await app().manageSubscriptions(url);
  }
  assert.deepEqual([iap.managed, openedUrls], [0, urls]);
});

// React Native throws at once for an empty address, without a promise to catch
test("never throws when the page cannot be opened", async (t) => {
  t.mock.method(Linking, "openURL", () => {
    throw new Error("Invalid URL: cannot be empty");
  });
  await assert.doesNotReject(app().manageSubscriptions(""));
});
