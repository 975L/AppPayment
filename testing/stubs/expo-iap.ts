/*
 * (c) 2026: 975L <contact@975l.com>
 * (c) 2026: Laurent Marquet <laurent.marquet@laposte.net>
 *
 * This source file is subject to the MIT license that is bundled
 * with this source code in the file LICENSE.
 */

// The phone's store, played by a test: what it sells, what this store account holds, and how the next purchase ends
type Purchase = { id: string; productId: string; purchaseState: string; purchaseToken?: string; isAcknowledgedAndroid?: boolean };

export const ErrorCode = { UserCancelled: "user-cancelled", AlreadyOwned: "already-owned" };

export const iap = {
  connected: true,
  products: [] as { id: string; displayPrice: string; subscriptionOffers?: { offerTokenAndroid: string }[] }[],
  held: [] as Purchase[],
  // What the next requestPurchase does: emits a purchase, emits an error, or throws one
  next: null as null | { purchase: Purchase } | { error: string } | { thrown: string },
  requests: [] as unknown[],
  finished: [] as string[],
  // Those among them finished as used up, to be bought again
  consumed: [] as string[],
  restored: 0,
  // How often Apple's sheet of the subscriptions was shown, and whether it can be
  managed: 0,
  sheet: true,
  updated: [] as ((purchase: Purchase) => void)[],
  failed: [] as ((error: { code: string; productId?: string }) => void)[],
};

export function resetStore() {
  Object.assign(iap, {
    connected: true,
    products: [],
    held: [],
    next: null,
    requests: [],
    finished: [],
    consumed: [],
    restored: 0,
    managed: 0,
    sheet: true,
    updated: [],
    failed: [],
  });
}

export async function initConnection(): Promise<boolean> {
  return iap.connected;
}

export function purchaseUpdatedListener(listener: (purchase: Purchase) => void) {
  iap.updated.push(listener);

  return { remove() {} };
}

export function purchaseErrorListener(listener: (error: { code: string; productId?: string }) => void) {
  iap.failed.push(listener);

  return { remove() {} };
}

export async function fetchProducts({ skus }: { skus: string[] }) {
  return iap.products.filter((product) => skus.includes(product.id));
}

export async function requestPurchase(args: { request: { google: { skus: string[] } } }) {
  iap.requests.push(args);
  const next = iap.next;
  const productId = args.request.google.skus[0];
  if (null !== next && "thrown" in next) {
    throw Object.assign(new Error(next.thrown), { code: next.thrown });
  }
  setTimeout(() => {
    if (null !== next && "purchase" in next) {
      iap.updated.forEach((listener) => listener(next.purchase));
    } else if (null !== next && "error" in next) {
      iap.failed.forEach((listener) => listener({ code: next.error, productId }));
    }
  }, 0);

  return null;
}

export async function finishTransaction({ purchase, isConsumable }: { purchase: Purchase; isConsumable?: boolean }) {
  iap.finished.push(purchase.id);
  if (true === isConsumable) {
    iap.consumed.push(purchase.id);
  }
}

export async function restorePurchases() {
  iap.restored += 1;
}

export async function showManageSubscriptionsIOS() {
  if (!iap.sheet) {
    throw new Error("No sheet");
  }
  iap.managed += 1;

  return [];
}

export async function getAvailablePurchases() {
  return iap.held;
}
