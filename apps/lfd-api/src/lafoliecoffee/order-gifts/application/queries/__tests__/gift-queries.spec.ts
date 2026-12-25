import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  AFTER,
  BREAD,
  CIDER,
  GALETTE,
  giftOffer,
  NOW,
} from "../../../domain/entities/__tests__/gift-offer.fixture.js";
import type { GiftOffer } from "../../../domain/entities/gift-offer.js";
import { GiftOfferNotFoundError } from "../../../domain/errors/gift-offer-errors.js";
import {
  AllOffers,
  article,
  FixedEngagements,
  FixedGiftArticles,
  FixedGiftOperations,
  InMemoryGiftOffers,
  OpenOffers,
} from "../../services/__tests__/gift-doubles.js";
import { GetGiftOfferHandler } from "../get-gift-offer.handler.js";
import { GetGiftOfferQuery } from "../get-gift-offer.query.js";
import { ListGiftOffersHandler } from "../list-gift-offers.handler.js";
import { ListShopGiftsHandler } from "../list-shop-gifts.handler.js";
import { ListShopGiftsQuery } from "../list-shop-gifts.query.js";

type Counts = Readonly<Record<string, readonly [number, number]>>;

const BOTTLE = article(CIDER, { name: "Cidre", translations: { en: "Cider" } });

function shop(seed: readonly GiftOffer[], counts: Counts = {}, served = [GALETTE]) {
  const operations = new FixedGiftOperations([GALETTE, "GAL-PRO"]);
  const handler = new ListShopGiftsHandler(
    new OpenOffers(new InMemoryGiftOffers(seed)),
    new FixedEngagements(counts),
    operations,
    new FixedGiftArticles([BOTTLE], served),
    new FixedClock(NOW),
  );
  return { handler, operations };
}

describe("ListShopGiftsHandler", () => {
  it("rend les offres où il en reste, l'article offert et ceux servis à l'appelant", async () => {
    const { handler } = shop(
      [giftOffer({}, "full"), giftOffer({ maxGifts: 3 }, "given"), giftOffer({}, "left")],
      { full: [2, 2], given: [1, 3], left: [1, 9] },
    );

    expect(await handler.execute(new ListShopGiftsQuery(null))).toEqual([
      {
        offerId: "left",
        item: { sku: CIDER, name: { fr: "Cidre", en: "Cider" }, image: null },
        rule: "per_item",
        orderLimit: 2,
        skus: [GALETTE],
      },
    ]);
  });

  it("la clientèle suit la société ; une offre sans article servi se tait", async () => {
    const seed = [giftOffer({}, "a"), giftOffer({ audience: "pro" }, "b")];

    const mine = await shop(seed).handler.execute(new ListShopGiftsQuery("company_1"));
    expect(mine.map((gift) => gift.offerId)).toEqual(["b"]);
    expect(await shop(seed, {}, [BREAD]).handler.execute(new ListShopGiftsQuery(null))).toEqual([]);
  });

  it("sans offre ouverte, ne lit pas les opérations", async () => {
    const { handler, operations } = shop([]);

    expect(await handler.execute(new ListShopGiftsQuery(null))).toEqual([]);
    expect(operations.reads).toBe(0);
  });
});

describe("la lecture de l'équipe", () => {
  function admin(seed: readonly GiftOffer[], counts: Counts = {}) {
    const ports = [
      new AllOffers(new InMemoryGiftOffers(seed)),
      new FixedEngagements(counts),
      new FixedGiftArticles([BOTTLE]),
      new FixedClock(NOW),
    ] as const;
    return { list: new ListGiftOffersHandler(...ports), get: new GetGiftOfferHandler(...ports) };
  }

  it("dit l'état de chaque offre", async () => {
    const paused = giftOffer({}, "paused");
    paused.pause(NOW);
    const archived = giftOffer({}, "archived");
    archived.archive(NOW);
    const { list } = admin(
      [
        giftOffer({}, "open"),
        giftOffer({ maxGifts: 2 }, "exhausted"),
        giftOffer({ startsAt: AFTER }, "scheduled"),
        giftOffer({ endsAt: NOW }, "ended"),
        paused,
        archived,
      ],
      { exhausted: [1, 2] },
    );

    const views = await list.execute();

    // L'identifiant de chaque offre est l'état qu'on en attend.
    expect(views.map((view) => view.state)).toEqual(views.map((view) => view.id));
  });

  it("compte les commandes ET les pièces, avec et sans maximum", async () => {
    const { get } = admin([giftOffer({}, "free"), giftOffer({ maxGifts: 10 }, "capped")], {
      free: [1, 3],
      capped: [1, 3],
    });

    expect((await get.execute(new GetGiftOfferQuery("free"))).tally).toEqual({
      engagedOrders: 1,
      paidOrders: 0,
      remainingOrders: 1,
      engagedGifts: 3,
      remainingGifts: null,
    });
    expect((await get.execute(new GetGiftOfferQuery("capped"))).tally.remainingGifts).toBe(7);
  });

  it("nomme l'article d'aujourd'hui, et refuse une offre inconnue", async () => {
    const { get } = admin([giftOffer(), giftOffer({ itemSku: "PARTI" }, "gone")]);

    expect(await get.execute(new GetGiftOfferQuery("offer_1"))).toMatchObject({
      itemName: "Cidre",
    });
    expect(await get.execute(new GetGiftOfferQuery("gone"))).toMatchObject({ itemName: null });
    await expect(get.execute(new GetGiftOfferQuery("fantome"))).rejects.toThrow(
      GiftOfferNotFoundError,
    );
  });
});
