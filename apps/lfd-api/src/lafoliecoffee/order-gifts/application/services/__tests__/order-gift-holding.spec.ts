import { OrderGiftExhaustedError } from "../../../../orders/domain/errors/order-gift-errors.js";
import type { GiftedBasket } from "../../../../orders/domain/ports/order-gifts.js";
import {
  BREAD,
  CIDER,
  GALETTE,
  giftOffer,
  line,
  NOW,
} from "../../../domain/entities/__tests__/gift-offer.fixture.js";
import type { GiftOffer } from "../../../domain/entities/gift-offer.js";
import { OpenGiftOffersReader } from "../../../domain/ports/gift-offers.reader.js";
import { OrderGiftHolding } from "../order-gift-holding.js";
import {
  article,
  FixedEngagements,
  FixedGiftArticles,
  FixedGiftOperations,
  InMemoryGiftOffers,
  OpenOffers,
} from "./gift-doubles.js";

const BASKET: GiftedBasket = {
  lines: [line(GALETTE, 3), line(BREAD, 1)],
  clientele: "public",
  at: NOW,
};

function scene(
  seed: readonly GiftOffer[],
  options: {
    readonly counts?: Readonly<Record<string, readonly [number, number]>>;
    readonly articles?: FixedGiftArticles;
    readonly open?: OpenGiftOffersReader;
  } = {},
) {
  const trace: string[] = [];
  const offers = new InMemoryGiftOffers(seed, trace);
  const holding = new OrderGiftHolding(
    options.open ?? new OpenOffers(offers),
    offers,
    new FixedEngagements(options.counts, trace),
    new FixedGiftOperations(),
    options.articles ?? new FixedGiftArticles(),
  );
  return { holding, offers, trace };
}

describe("OrderGiftHolding.propose", () => {
  it("sans article d'opération au panier, ne lit pas les offres", async () => {
    class UnreadOpen extends OpenGiftOffersReader {
      openTo(): Promise<readonly GiftOffer[]> {
        return Promise.reject(new Error("rien ne devait se lire"));
      }
    }
    const { holding } = scene([], { open: new UnreadOpen() });

    expect(await holding.propose({ ...BASKET, lines: [line(BREAD, 1)] }, null)).toBeNull();
  });

  it("sans offre ouverte à cette clientèle, ne compte rien", async () => {
    const { holding, trace } = scene([giftOffer({ audience: "pro" })]);

    expect(await holding.propose(BASKET, null)).toBeNull();
    expect(trace).toEqual([]);
  });

  it("compose la ligne : l'article du catalogue, une pièce par galette", async () => {
    const { holding } = scene([giftOffer()]);

    expect(await holding.propose(BASKET, null)).toEqual({
      offerId: "offer_1",
      sku: CIDER,
      productName: "Cidre",
      vatRate: 20,
      quantity: 3,
      allergens: null,
      productId: null,
      categoryId: null,
      madeToOrder: null,
    });
  });

  it("une seule offre : la plus ancienne où il en reste", async () => {
    const { holding } = scene([giftOffer({}, "a"), giftOffer({}, "b"), giftOffer({}, "c")], {
      counts: { a: [2, 2] },
    });

    expect((await holding.propose(BASKET, null))?.offerId).toBe("b");
  });

  it("rien si l'article est sorti du catalogue ou passé au poids", async () => {
    for (const articles of [
      new FixedGiftArticles([]),
      new FixedGiftArticles([article(CIDER, { saleUnit: "weight" })]),
    ]) {
      expect(await scene([giftOffer()], { articles }).holding.propose(BASKET, null)).toBeNull();
    }
  });

  it("rien si l'article offert est déjà au panier : la passation l'écrirait en double", async () => {
    const lines = [...BASKET.lines, { sku: CIDER, quantity: 2 }];
    expect(await scene([giftOffer()]).holding.propose({ ...BASKET, lines }, null)).toBeNull();
  });

  it("une panne de lecture remonte : elle n'est pas prise pour « aucune offre »", async () => {
    class BrokenOpen extends OpenGiftOffersReader {
      openTo(): Promise<readonly GiftOffer[]> {
        return Promise.reject(new Error("base injoignable"));
      }
    }

    await expect(
      scene([], { open: new BrokenOpen() }).holding.propose(BASKET, null),
    ).rejects.toThrow("base injoignable");
  });
});

describe("OrderGiftHolding.propose — le cadeau que le client a vu (C6)", () => {
  it("applique l'offre annoncée, même si une plus ancienne a rouvert", async () => {
    const { holding } = scene([giftOffer({}, "a"), giftOffer({}, "b")]);

    expect((await holding.propose(BASKET, { offerId: "b" }))?.offerId).toBe("b");
  });

  it("la refuse disparue, épuisée, ou donnant moins que ce qui a été vu", async () => {
    const seed = [giftOffer({ maxGifts: 4 }, "a"), giftOffer({}, "b")];
    const refused = [
      scene([giftOffer({}, "b")]).holding.propose(BASKET, { offerId: "a" }),
      scene(seed, { counts: { a: [2, 2] } }).holding.propose(BASKET, { offerId: "a" }),
      scene(seed, { counts: { a: [1, 2] } }).holding.propose(BASKET, { offerId: "a", quantity: 3 }),
    ];

    for (const attempt of refused) {
      await expect(attempt).rejects.toThrow(OrderGiftExhaustedError);
    }
    const { holding } = scene(seed, { counts: { a: [1, 2] } });
    expect((await holding.propose(BASKET, { offerId: "a", quantity: 2 }))?.quantity).toBe(2);
  });
});

describe("OrderGiftHolding.hold", () => {
  async function composed(counts: Readonly<Record<string, readonly [number, number]>>) {
    const seed = [giftOffer({ maxGifts: 4 })];
    const gift = await scene(seed).holding.propose(BASKET, null);
    if (gift === null) {
      throw new TypeError("la scène compose un cadeau");
    }
    return { gift, ...scene(seed, { counts }) };
  }

  it("verrouille, PUIS compte", async () => {
    const { holding, gift, trace } = await composed({ offer_1: [1, 1] });

    await holding.hold(gift, NOW);

    expect(trace).toEqual(["lock offer_1", "count offer_1"]);
  });

  it.each<[string, readonly [number, number]]>([
    ["le seuil est atteint", [2, 0]],
    ["le maximum ne couvre plus toute la quantité composée", [1, 2]],
  ])("refuse quand %s — jamais moins que ce qui a été annoncé", async (_label, count) => {
    const { holding, gift } = await composed({ offer_1: count });

    await expect(holding.hold(gift, NOW)).rejects.toThrow(OrderGiftExhaustedError);
  });

  it("juge l'offre relue sous le verrou : suspendue entre-temps, elle refuse", async () => {
    const { holding, gift, offers } = await composed({});
    offers.stored("offer_1").pause(NOW);

    await expect(holding.hold(gift, NOW)).rejects.toThrow(OrderGiftExhaustedError);
  });
});
