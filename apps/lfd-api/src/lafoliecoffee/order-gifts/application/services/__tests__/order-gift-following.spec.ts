import { OrderGiftExhaustedError } from "../../../../orders/domain/errors/order-gift-errors.js";
import type { OrderGiftLine } from "../../../../orders/domain/value-objects/gift-line.js";
import {
  CIDER,
  GALETTE,
  giftOffer,
  line,
} from "../../../domain/entities/__tests__/gift-offer.fixture.js";
import { OrderGiftFollowing } from "../order-gift-following.js";
import {
  AllOffers,
  FixedEngagements,
  FixedGiftArticles,
  FixedGiftOperations,
  InMemoryGiftOffers,
} from "./gift-doubles.js";

const SOLD_CIDER = "CID-VENDU";

const CURRENT: OrderGiftLine = {
  offerId: "offer_1",
  sku: CIDER,
  productName: "Cidre d'alors",
  vatRate: 20,
  quantity: 3,
  allergens: null,
  productId: null,
  categoryId: null,
  madeToOrder: null,
};

function scene(count: readonly [number, number] = [1, 3], maxGifts: number | null = null) {
  const trace: string[] = [];
  const offers = new InMemoryGiftOffers([giftOffer({ maxGifts })], trace);
  const following = new OrderGiftFollowing(
    new AllOffers(offers),
    offers,
    new FixedEngagements({ offer_1: count }, trace),
    // Retirée depuis : ses articles se lisent quand même.
    new FixedGiftOperations([GALETTE, SOLD_CIDER], true),
    // Le cidre vendu est retiré lui aussi : seul le produit figé dit ce qu'il est.
    new FixedGiftArticles([]),
  );
  const revised = (after: number, current = CURRENT) =>
    following.revised({
      current,
      before: [line(GALETTE, 3)],
      after: after === 0 ? [] : [line(GALETTE, after)],
    });
  return { following, revised, trace };
}

describe("OrderGiftFollowing", () => {
  it("recalcule la quantité seule ; la ligne part avec le dernier article", async () => {
    const { revised } = scene();

    expect(await revised(2)).toEqual({ ...CURRENT, quantity: 2 });
    expect(await revised(0)).toBeNull();
  });

  it("les cidres achetés ne comptent pas, même retirés du catalogue depuis", async () => {
    const { following } = scene();
    const current = { ...CURRENT, productId: "cidre", quantity: 1 };
    const bought = { ...line(SOLD_CIDER, 2), productId: "cidre" };

    const revised = (after: ReturnType<typeof line>[]) =>
      following.revised({ current, before: [line(GALETTE, 1), bought], after });

    expect((await revised([line(GALETTE, 2), line(SOLD_CIDER, 5)]))?.quantity).toBe(2);
    expect(await revised([line(SOLD_CIDER, 2)])).toBeNull();
  });

  it("une offre introuvable garde la promesse telle quelle", async () => {
    const orphan = { ...CURRENT, offerId: "fantome" };

    expect(await scene().revised(0, orphan)).toBe(orphan);
  });

  it("engage les pièces ajoutées sous le verrou, dans la limite du maximum", async () => {
    const { following, trace } = scene([1, 3], 5);

    await following.holdAdded("offer_1", 2);
    expect(trace).toEqual(["lock offer_1", "count offer_1"]);
    await expect(following.holdAdded("offer_1", 3)).rejects.toThrow(OrderGiftExhaustedError);
  });
});
