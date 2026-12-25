import { millicentsFromCents } from "@lfd/money";

import type { RevisableDiscount } from "../../../../domain/services/basket-discount-replay.js";
import type { OrderLineSnapshot } from "../../../../domain/value-objects/order-line.js";
import { supplementReplayOf, tierQuantitiesOf, vatRateChangeOf } from "../supplement-basis.js";

/**
 * **Ce sur quoi le complément se chiffre** (`le-pointage-et-les-rattrapages.md`,
 * arbitrages de Hugo au § 35, révisés par le § 36) : le palier de la quantité
 * totale, les pourcentages de l'origine rejoués, et le refus d'un taux changé.
 */

const ORIGIN_LINE: OrderLineSnapshot = {
  sku: "CRO",
  productName: "Croissant",
  unitPriceMillicents: millicentsFromCents(200),
  vatRate: 5.5,
  saleUnit: "piece",
  quantity: 10,
  lineTotalCents: 2_000,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pricing: null,
  allergens: null,
  pickupDiscountEligible: true,
  productId: null,
  categoryId: null,
  madeToOrder: null,
  optionChoices: [],
};

function discount(over: Partial<RevisableDiscount>): RevisableDiscount {
  return {
    orderDiscountId: "disc_1",
    promotionId: "promo_1",
    adjustment: { mode: "percent", bp: 1_000 },
    label: "Remise",
    servedLabel: null,
    coveredSkus: ["CRO"],
    amountCents: 200,
    amountTtcCents: null,
    terms: null,
    ...over,
  };
}

describe("tierQuantitiesOf — le palier sur la quantité totale livrée", () => {
  it("🔴 10 croissants remis, 2 en plus : le palier se juge sur 12", () => {
    const tiers = tierQuantitiesOf(
      [{ sku: "CRO", quantity: 10, saleUnit: "piece" }],
      [{ sku: "CRO", quantity: 2 }],
    );

    expect(tiers).toEqual(new Map([["CRO", 12]]));
  });

  it("🔴 le bon de l'origine et ceux des compléments déjà écrits s'additionnent", () => {
    const tiers = tierQuantitiesOf(
      [
        { sku: "CRO", quantity: 10, saleUnit: "piece" },
        { sku: "CRO", quantity: 5, saleUnit: "piece" },
      ],
      [{ sku: "CRO", quantity: 2 }],
    );

    expect(tiers).toEqual(new Map([["CRO", 17]]));
  });

  it("un article absent du bon remis se juge sur sa propre quantité", () => {
    expect(
      tierQuantitiesOf(
        [{ sku: "CRO", quantity: 10, saleUnit: "piece" }],
        [{ sku: "PAI", quantity: 3 }],
      ),
    ).toEqual(new Map([["PAI", 3]]));
  });

  it("une autre unité ne s'additionne pas : des grammes ne font pas des pièces", () => {
    expect(
      tierQuantitiesOf(
        [{ sku: "CRO", quantity: 1_000, saleUnit: "weight" }],
        [{ sku: "CRO", quantity: 2, saleUnit: "piece" }],
      ),
    ).toEqual(new Map([["CRO", 2]]));
  });
});

describe("supplementReplayOf — la remise habituelle rejouée, comme le reliquat", () => {
  it("🔴 les pourcentages de l'origine restent, les montants fixes sortent", () => {
    const percent = discount({});
    const fixed = discount({
      orderDiscountId: "disc_2",
      adjustment: { mode: "amount", cents: 300 },
    });

    const replay = supplementReplayOf({
      activeDiscounts: [percent, fixed],
      discountPromotionId: null,
      discountAdjustment: null,
      discountLabel: null,
      discountCents: 500,
      discountTtcCents: null,
      lines: [ORIGIN_LINE],
    });

    expect(replay.discounts).toEqual([percent]);
    expect(replay.lines).toEqual([ORIGIN_LINE]);
  });

  it("une pièce de plus d'un cadeau n'est pas offerte : sa ligne ne se rejoue pas", () => {
    const replay = supplementReplayOf({
      activeDiscounts: [],
      discountPromotionId: null,
      discountAdjustment: null,
      discountLabel: null,
      discountCents: 0,
      discountTtcCents: null,
      lines: [ORIGIN_LINE, { ...ORIGIN_LINE, sku: "CID", giftOfferId: "offer_1" }],
    });

    expect(replay.lines).toEqual([ORIGIN_LINE]);
  });

  it("sans remise sur l'origine, rien à rejouer — et aucune promotion jugée à neuf", () => {
    const replay = supplementReplayOf({
      activeDiscounts: [],
      discountPromotionId: null,
      discountAdjustment: null,
      discountLabel: null,
      discountCents: 0,
      discountTtcCents: null,
      lines: [ORIGIN_LINE],
    });

    expect(replay.discounts).toEqual([]);
  });
});

describe("vatRateChangeOf — le même article à deux taux sur une facture", () => {
  it("🔴 un taux d'aujourd'hui différent de celui de l'origine est nommé", () => {
    expect(
      vatRateChangeOf([ORIGIN_LINE], [{ sku: "CRO", productName: "Croissant", vatRate: 10 }]),
    ).toEqual({ sku: "CRO", productName: "Croissant", originRate: 5.5, currentRate: 10 });
  });

  it("le même taux, ou un article absent de l'origine : rien à refuser", () => {
    expect(
      vatRateChangeOf(
        [ORIGIN_LINE],
        [
          { sku: "CRO", productName: "Croissant", vatRate: 5.5 },
          { sku: "PAI", productName: "Pain", vatRate: 20 },
        ],
      ),
    ).toBeNull();
  });
});
