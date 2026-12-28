import * as Iap from "expo-iap";
import { Linking, Platform } from "react-native";

// How a purchase ended, for the screen to say: given by the site, waiting on the store (a payment still to clear), let go by the buyer, needing an account, the store or the site out of reach, or refused. An app adds its own refusals
export type Ended = "bought" | "pending" | "cancelled" | "account" | "unavailable" | "failed";

// How the stores sell a product: once, or by subscription
export type Kind = "in-app" | "subs";

// The store the site checks a proof with
export type Store = "apple" | "google";

// What the site needs to check a purchase with its store
export type Proof = { transactionId: string } | { productId: string; purchaseToken: string | null | undefined };

// The token tying a purchase to an account of the site, or why there is none
export type Token<R extends string = never> = { token: string } | { refused: Ended | R };

export type PurchaseOptions<R extends string = never> = {
  // How a product is sold, null for one that is not the app's: neither sold nor reported
  kindOf: (productId: string) => Kind | null;
  // Whether a product sold once is bought again each time it is used up, none being so otherwise, a subscription never; the store must hold it as such
  consumable?: (productId: string) => boolean;
  // Whether the phone is connected to an account that may buy
  buyer: () => Promise<boolean>;
  // The token a purchase is made under, unless buy() is given another; throwing means the site is out of reach
  token: () => Promise<Token<R>>;
  // Has the site check a proof and give what was bought: "bought" alone finishes the purchase at the store; throwing means the site is out of reach
  prove: (proof: Proof, sent: { store: Store; kind: Kind }) => Promise<Ended | R>;
  // What the app reads again once the site gave something, asked once for several purchases
  onGiven?: () => Promise<unknown>;
  // How a purchase of a product already owned ends, from what its restoration gave (see restoreAll)
  owned?: (restored: number) => Ended | R;
  // Whether the purchases Google holds as acknowledged are sent again too, the unfinished ones alone otherwise
  resumeAll?: () => Promise<boolean>;
};

// The store of this phone, named as the site's routes name it
const currentStore = (): Store => ("ios" === Platform.OS ? "apple" : "google");

// The pages of Apple's store: a subscription paid elsewhere is not in the sheet of the phone
const applePages = "https://apps.apple.com";

// Whether an address is a page of Apple's store, one that cannot be read being none
function isApplePage(url: string): boolean {
  try {
    return applePages === new URL(url).origin;
  } catch {
    return false;
  }
}

// A buyer closing the store's sheet is no failure
const errorOutcome = (code: string | undefined): Ended => (Iap.ErrorCode.UserCancelled === code ? "cancelled" : "failed");

// The proof of a purchase: Apple's transaction, or Google's token with its product
const proofOf = (purchase: Iap.Purchase): Proof =>
  "apple" === currentStore()
    ? { transactionId: purchase.transactionId ?? purchase.id }
    : { productId: purchase.productId, purchaseToken: purchase.purchaseToken };

// The purchases made on a screen, each waiting for the answer the listeners bring
function createWaiting<O extends string>() {
  const waiting = new Map<string, (outcome: O | Ended) => void>();

  // Gives its answer to the purchase of a product, once, or to all of them when the store names none
  function answer(productId: string | null | undefined, outcome: O | Ended): void {
    for (const [id, resolve] of waiting) {
      if (id === (productId ?? id)) {
        waiting.delete(id);
        resolve(outcome);
      }
    }
  }

  // Waits for the answer of a product, a purchase of it still waiting being let go
  function wait(productId: string): Promise<O | Ended> {
    answer(productId, "cancelled");

    return new Promise((resolve) => waiting.set(productId, resolve));
  }

  return { answer, wait };
}

// The connection to the phone's store, made once and listening from then on: a purchase arrives through the listener, not through requestPurchase, and the store replays there the ones never finished. Asked again after a failure
function createConnection(onPurchase: (purchase: Iap.Purchase) => void, onError: Parameters<typeof Iap.purchaseErrorListener>[0]) {
  let ready: Promise<boolean> | null = null;

  // Listens only once connected
  async function open(): Promise<boolean> {
    const connected = await Iap.initConnection().catch(() => false);
    if (!connected) {
      ready = null;

      return false;
    }
    Iap.purchaseUpdatedListener(onPurchase);
    Iap.purchaseErrorListener(onError);

    return true;
  }

  return (): Promise<boolean> => (ready ??= open());
}

// What the store sells, and Google's offer token of each subscription, kept from its price since Google sells a subscription by it
function createOffers(kindOf: PurchaseOptions["kindOf"], connect: () => Promise<boolean>) {
  const offerTokens = new Map<string, string>();

  // The products of one kind, the store not being asked for none
  async function fetchKind(productIds: string[], type: Kind): Promise<Iap.Product[]> {
    const skus = productIds.filter((id) => type === kindOf(id));

    return 0 === skus.length ? [] : (((await Iap.fetchProducts({ skus, type })) ?? []) as Iap.Product[]);
  }

  // The price of each product as the store writes it, in the buyer's currency, by product id. One the store does not sell yet is left out, the app then selling nothing for it
  async function storePrices(productIds: string[]): Promise<Record<string, string>> {
    if (0 === productIds.length || !(await connect())) {
      return {};
    }
    try {
      const products = [...(await fetchKind(productIds, "in-app")), ...(await fetchKind(productIds, "subs"))];
      for (const product of products) {
        const token = (product as { subscriptionOffers?: { offerTokenAndroid?: string | null }[] | null }).subscriptionOffers?.[0]
          ?.offerTokenAndroid;
        if (token) {
          offerTokens.set(product.id, token);
        }
      }

      return Object.fromEntries(products.map((product) => [product.id, product.displayPrice]));
    } catch {
      return {};
    }
  }

  // The offer token of a subscription, its price asked when no screen has shown it yet
  async function offerToken(productId: string): Promise<string | undefined> {
    if (!offerTokens.has(productId)) {
      await storePrices([productId]);
    }

    return offerTokens.get(productId);
  }

  return { storePrices, offerToken };
}

// What the store is asked for, tied to the buyer's account by the token
function requestOf(productId: string, kind: Kind, token: string, offerToken?: string): Parameters<typeof Iap.requestPurchase>[0] {
  const apple = { sku: productId, appAccountToken: token };
  const google = { skus: [productId], obfuscatedAccountId: token };
  if ("in-app" === kind) {
    return { request: { apple, google }, type: "in-app" };
  }

  return {
    request: { apple, google: { ...google, subscriptionOffers: undefined === offerToken ? [] : [{ sku: productId, offerToken }] } },
    type: "subs",
  };
}

// What becomes of the purchases handed by the store: the site is asked, and only what it gave is finished
function createReports<R extends string>({ kindOf, consumable, prove, onGiven }: PurchaseOptions<R>) {
  // What the app reads again, a failure there taking nothing back from a purchase given
  const refresh = async (): Promise<void> => {
    await onGiven?.().catch(() => {});
  };

  // Sends a purchase to the site and finishes it at the store once given only: Google refunds a purchase left unacknowledged, Apple offers it again on the next launch
  async function send(purchase: Iap.Purchase): Promise<Ended | R> {
    const kind = kindOf(purchase.productId);
    if (null === kind) {
      return "failed";
    }
    if ("purchased" !== purchase.purchaseState) {
      return "pending";
    }
    const outcome = await prove(proofOf(purchase), { store: currentStore(), kind }).catch(() => "unavailable" as const);
    if ("bought" === outcome) {
      // Google refuses to use up a subscription, which would be left unacknowledged, then refunded
      const isConsumable = "in-app" === kind && true === consumable?.(purchase.productId);
      await Iap.finishTransaction({ purchase, isConsumable }).catch(() => {});
    }

    return outcome;
  }

  // Sends one purchase, what it gave being read again
  async function report(purchase: Iap.Purchase): Promise<Ended | R> {
    const outcome = await send(purchase);
    if ("bought" === outcome) {
      await refresh();
    }

    return outcome;
  }

  // Sends the app's products among several purchases. Says how many the site gave, -1 when it gave none for being out of reach
  async function reportAll(purchases: Iap.Purchase[]): Promise<number> {
    const outcomes: (Ended | R)[] = [];
    for (const purchase of purchases.filter((one) => null !== kindOf(one.productId))) {
      outcomes.push(await send(purchase));
    }
    const given = outcomes.filter((outcome) => "bought" === outcome).length;
    if (0 < given) {
      await refresh();
    }

    return 0 === given && outcomes.includes("unavailable") ? -1 : given;
  }

  return { report, reportAll };
}

// The purchases of an app: made in the phone's store, given by the site once it has checked their proof, and finished at the store only then. Created once, by the app's own purchase module, which names its own refusals, never guessed from its answers
export function createPurchases<R extends string = never>(options: PurchaseOptions<NoInfer<R>>) {
  type Outcome = Ended | R;
  const { kindOf, buyer, owned = (restored) => (0 < restored ? "bought" : "failed"), resumeAll } = options;
  const { answer, wait } = createWaiting<R>();
  const { report, reportAll } = createReports(options);
  const connect = createConnection(
    (purchase) => void report(purchase).then((outcome) => answer(purchase.productId, outcome)),
    (error) => answer(error.productId, errorOutcome(error.code)),
  );
  const { storePrices, offerToken } = createOffers(kindOf, connect);
  let resumed = false;

  // "Restore my purchases": all this store account holds is sent to the site again, harmlessly for what the account has already. Says how many the site gave, -1 when the store or the site could not be asked
  async function restoreAll(): Promise<number> {
    if (!(await buyer()) || !(await connect())) {
      return -1;
    }
    let purchases: Iap.Purchase[];
    try {
      await Iap.restorePurchases();
      purchases = await Iap.getAvailablePurchases();
    } catch {
      return -1;
    }

    return reportAll(purchases);
  }

  // Once a run, the purchases left unfinished are sent again: one paid while the site could not be reached, or the app closed before it answered. Apple replays them through the listener as soon as the store is connected, Google lists them, unacknowledged
  async function resumePurchases(): Promise<void> {
    if (resumed || !(await buyer()) || !(await connect())) {
      return;
    }
    resumed = true;
    if ("google" !== currentStore()) {
      return;
    }
    const purchases = await Iap.getAvailablePurchases().catch(() => [] as Iap.Purchase[]);
    const all = true === (await resumeAll?.());
    await reportAll(purchases.filter((one) => all || true !== (one as Iap.PurchaseAndroid).isAcknowledgedAndroid));
  }

  // Buys a product in the store under the buyer's account: the site gives it once it has checked the store's proof. One already owned is restored instead
  async function buy(productId: string, token: () => Promise<Token<R>> = options.token): Promise<Outcome> {
    const kind = kindOf(productId);
    if (null === kind) {
      return "failed";
    }
    if (!(await buyer())) {
      return "account";
    }
    const given = await token().catch((): Token<R> => ({ refused: "unavailable" }));
    if ("refused" in given) {
      return given.refused;
    }
    if (!(await connect())) {
      return "unavailable";
    }
    const byOffer = "subs" === kind && "google" === currentStore();
    const offer = byOffer ? await offerToken(productId) : undefined;
    if (byOffer && undefined === offer) {
      return "unavailable";
    }

    const outcome = wait(productId);
    try {
      await Iap.requestPurchase(requestOf(productId, kind, given.token, offer));
    } catch (error) {
      // Let go first: what the listeners hear while restoring is not this purchase's answer
      answer(productId, "cancelled");
      const { code } = error as { code?: string };

      return Iap.ErrorCode.AlreadyOwned === code ? owned(await restoreAll()) : errorOutcome(code);
    }

    return outcome;
  }

  // Where the buyer changes or stops a subscription, from the address the site gives: Apple's own sheet over the app on an iPhone, the page of the store otherwise. Never throws; settles once Apple's sheet is closed, or as soon as the page opens
  async function manageSubscriptions(url: string): Promise<void> {
    if ("apple" === currentStore() && isApplePage(url) && (await connect())) {
      try {
        await Iap.showManageSubscriptionsIOS();

        return;
      } catch {
        // No sheet to show, its page does as much
      }
    }
    try {
      await Linking.openURL(url);
    } catch {
      // An address missing or that nothing opens leaves the buyer on the screen
    }
  }

  return { storePrices, buy, manageSubscriptions, report, restoreAll, resumePurchases };
}
