import type { PromotionBuyerKind } from "../../../../promotions/domain/promotion-targeting.js";
import { livePromotion } from "../../../../promotions/domain/__tests__/live-promotion.fixture.js";
import type { LivePromotion } from "../../../../promotions/domain/live-promotion.js";
import { priceBasket } from "../../../domain/services/price-basket.js";
import type { OrderContent } from "../order-content.js";
import { loadedOrRefused, type PricingRequest } from "../pricing-context.service.js";
import { LABO, pricingContextOf, ZONE } from "./pricing-context.doubles.js";
import { PRICED_AT } from "./shop-cart-quoting.doubles.js";

/**
 * **Le chiffrage lit le public des promotions, pas la porte**
 * (`plan-fiche-comptoir-et-promotions.md`, § 7, B1–B2) : une fiche sans
 * compte saisie par l'équipe garde la porte `registered`, mais une promotion
 * « particuliers inscrits » ne la vise plus quand le public figé dit autre
 * chose — à la passation comme à la révision.
 */
const DAY_MS = 86_400_000;

const CONTENT: OrderContent = {
  fulfillmentMethod: "delivery",
  deliveryAddress: { ...LABO, label: "" },
  deliveryAddressId: null,
  pickupAddressId: null,
  requestedDeliveryDate: null,
  note: "",
  lines: [{ sku: "PAI-001", quantity: 2 }],
};

/** L'équipe saisit la fiche d'un particulier : porte `registered`, sans société. */
function atCounter(promotionBuyerKind?: PromotionBuyerKind): PricingRequest {
  return {
    content: CONTENT,
    parties: {
      companyId: null,
      placedByUserId: "usr_fiche",
      placedByStaffId: "staff_1",
      buyerKind: "registered",
      exceedItemLimits: false,
      ...(promotionBuyerKind === undefined ? {} : { promotionBuyerKind }),
    },
    revised: null,
    caller: "checkout",
    vatMethod: "exact_ht",
    frozenDeliveryVatMode: null,
    frozenAudience: null,
    frozenDeliveryFee: null,
    offeredDelivery: false,
    negotiated: { payerCompanyId: null, day: null },
  };
}

/** « Livraison offerte » aux particuliers INSCRITS, depuis la veille du chiffrage. */
const TO_REGISTERED: LivePromotion = livePromotion({
  id: "promo_inscrits",
  label: "Merci d'être inscrit",
  effect: { kind: "free_delivery" },
  audience: { kind: "individuals_registered" },
  fulfillment: { kind: "delivery_fee", delivery: { zones: [ZONE.id] } },
  validFrom: new Date(PRICED_AT.getTime() - DAY_MS),
});

async function offeredFor(request: PricingRequest): Promise<string | null> {
  const { loader } = pricingContextOf({ deliveryFeePromotions: [TO_REGISTERED] });
  const { context } = loadedOrRefused(await loader.load(request));
  const amounts = priceBasket(
    context,
    { vatMethod: "exact_ht", handoverAt: null },
    { lateFee: null },
  );
  return amounts.terms.freeDelivery?.promotion?.promotionId ?? null;
}

describe("PricingContext — le public des promotions d'une fiche du comptoir", () => {
  it("sans public figé, la porte fait foi : la promotion des inscrits s'applique", async () => {
    await expect(offeredFor(atCounter())).resolves.toBe("promo_inscrits");
  });

  it.each<PromotionBuyerKind>(["guest", "unknown"])(
    "public « %s » : la promotion des inscrits ne s'applique pas, malgré la porte",
    async (kind) => {
      await expect(offeredFor(atCounter(kind))).resolves.toBeNull();
    },
  );

  it("la révision rechiffre avec le public figé, pas avec la porte (B1)", async () => {
    const revised: PricingRequest = {
      ...atCounter("guest"),
      revised: { lines: [], discounts: [] },
      frozenDeliveryFee: { zoneId: ZONE.id, fee: ZONE.fee, freeDeliveryThresholdCents: null },
    };

    await expect(offeredFor(revised)).resolves.toBeNull();
  });
});
