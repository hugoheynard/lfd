import type { FrozenOrderAdjustments } from "../../../../orders/domain/ports/shortfall-decision.reader.js";
import { DeliveryNote, type DeliveryNoteSource } from "../../entities/delivery-note.js";
import {
  DeliveredCorrectionRefusedError,
  DeliveredCorrectionUnchangedError,
  DeliveredInputInvalidError,
} from "../../errors/delivered-correction-errors.js";
import type { DeliveryNoteSourceLine } from "../../value-objects/delivery-note-line.js";
import {
  deliveredCorrectionOutcomeOf,
  deliveredQuantitiesOf,
  sameDeliveredSeen,
} from "../delivered-correction-outcome.js";
import { departingSourceOf } from "../departing-source.js";

/**
 * Le livré corrigé, en pur (`plan-pointage-avant-facture.md`, §§ 33 et 34) :
 * la saisie jugée contre la commande avant tout calcul, puis une seule
 * fonction pour l'aperçu et le geste, aux arrondis mêmes du bon.
 */

const PLANNED_AT = new Date(1_000);
const HANDED_OVER_AT = new Date(3_000);

/** 10 croissants à 1,00 € HT, 5,5 %. */
const CROISSANTS: DeliveryNoteSourceLine = {
  sku: "CRO",
  productName: "Croissant",
  unitPriceMillicents: 100_000,
  vatRate: 5.5,
  quantity: 10,
  saleUnit: "piece",
  lineTotalCents: 1_000,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pickupDiscountEligible: true,
};

/** Les croissants, et des frais de livraison fixes de 8,00 €. */
const HT_ORDER: DeliveryNoteSource = {
  orderId: "ord_1",
  orderNumber: "ORD-7",
  lines: [CROISSANTS],
  terms: {
    subtotalCents: 1_000,
    ttcTerms: null,
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 800,
    deliveryVatMode: "standard",
    lateFeeCents: 0,
    lateFeeAdjustment: null,
    vatShares: [
      { rate: 5.5, amountCents: 55 },
      { rate: 20, amountCents: 160 },
    ],
    vatCents: 215,
    totalCents: 2_015,
  },
};

const HT_RULES: FrozenOrderAdjustments = {
  discounts: [],
  deliveryFee: { mode: "amount", cents: 800 },
  freeDelivery: null,
  lateFee: null,
  deliveryVatMode: "standard",
  exact: null,
};

/** Banana bread : étiquette 21,00 € à 5,5 % (HT résolu 19,90521 €). */
function bananaBread(quantity: number): DeliveryNoteSourceLine {
  return {
    sku: "BAN",
    productName: "Banana bread",
    unitPriceMillicents: 1_990_521,
    vatRate: 5.5,
    quantity,
    saleUnit: "piece",
    lineTotalCents: 1,
    unitPriceTtcCents: 2_100,
    lineTotalTtcCents: 2_100 * quantity,
    pickupDiscountEligible: true,
  };
}

/** Jus : étiquette 3,00 € à 20 %. */
function juice(quantity: number): DeliveryNoteSourceLine {
  return {
    sku: "JUS",
    productName: "Jus",
    unitPriceMillicents: 250_000,
    vatRate: 20,
    quantity,
    saleUnit: "piece",
    lineTotalCents: 1,
    unitPriceTtcCents: 300,
    lineTotalTtcCents: 300 * quantity,
    pickupDiscountEligible: true,
  };
}

const EXACT_RULES: FrozenOrderAdjustments = {
  discounts: [],
  deliveryFee: null,
  freeDelivery: null,
  lateFee: null,
  deliveryVatMode: null,
  exact: { voucherTtcCents: 0, deliveryFeeTtcCents: 0 },
};

/** Une commande composée en TTC : ses lignes et son en-tête, tels que le bon complet les porte. */
const EXACT_ORDER: DeliveryNoteSource = (() => {
  const raw: DeliveryNoteSource = {
    orderId: "ord_2",
    orderNumber: "ORD-9",
    lines: [bananaBread(3), juice(2)],
    terms: {
      ...HT_ORDER.terms,
      ttcTerms: { discountCents: 0, voucherCents: 0, deliveryFeeCents: 0, byRate: null },
    },
  };
  const { lines, terms } = departingSourceOf(raw, {
    departing: [
      { sku: "BAN", quantity: 3 },
      { sku: "JUS", quantity: 2 },
    ],
    adjustments: EXACT_RULES,
  });
  return { ...raw, lines, terms };
})();

/** Le bon remis de la commande, tel quel. */
function handedOver(order: DeliveryNoteSource): DeliveryNote {
  const note = DeliveryNote.planFromOrder("dn_1", order, PLANNED_AT);
  note.handOver(HANDED_OVER_AT, "2030-01-10");
  return note;
}

describe("deliveredQuantitiesOf — la saisie, avant tout calcul", () => {
  const TWO_ARTICLES: DeliveryNoteSource = { ...HT_ORDER, lines: [...HT_ORDER.lines, juice(2)] };

  it("rend le livré dans l'ordre des articles de la commande", () => {
    expect(
      deliveredQuantitiesOf(TWO_ARTICLES, [
        { sku: "JUS", quantity: 1 },
        { sku: "CRO", quantity: 6 },
      ]),
    ).toEqual([
      { sku: "CRO", quantity: 6 },
      { sku: "JUS", quantity: 1 },
    ]);
  });

  it.each([
    [
      "un article oublié",
      [{ sku: "CRO", quantity: 6 }],
      "delivery_notes.correction.article_missing",
    ],
    [
      "un article doublé",
      [
        { sku: "CRO", quantity: 6 },
        { sku: "CRO", quantity: 1 },
        { sku: "JUS", quantity: 1 },
      ],
      "delivery_notes.correction.article_twice",
    ],
    [
      "un article inventé",
      [
        { sku: "CRO", quantity: 6 },
        { sku: "JUS", quantity: 1 },
        { sku: "PAC", quantity: 1 },
      ],
      "delivery_notes.correction.article_unknown",
    ],
    [
      "une quantité au-delà de la commande",
      [
        { sku: "CRO", quantity: 11 },
        { sku: "JUS", quantity: 1 },
      ],
      "delivery_notes.correction.beyond_order",
    ],
    [
      "une quantité négative",
      [
        { sku: "CRO", quantity: -1 },
        { sku: "JUS", quantity: 1 },
      ],
      "delivery_notes.correction.quantity_invalid",
    ],
  ])("refuse %s, sans rien calculer", (_label, departing, code) => {
    let refusal: unknown = null;
    try {
      deliveredQuantitiesOf(TWO_ARTICLES, departing);
    } catch (caught: unknown) {
      refusal = caught;
    }

    expect(refusal).toBeInstanceOf(DeliveredInputInvalidError);
    expect(refusal).toMatchObject({ code });
  });

  it("additionne les lignes d'un même article pour la borne", () => {
    const split: DeliveryNoteSource = {
      ...HT_ORDER,
      lines: [CROISSANTS, { ...CROISSANTS, quantity: 2 }],
    };

    expect(deliveredQuantitiesOf(split, [{ sku: "CRO", quantity: 12 }])).toEqual([
      { sku: "CRO", quantity: 12 },
    ]);
  });
});

describe("deliveredCorrectionOutcomeOf — l'aperçu et le geste", () => {
  it("une commande HT : les deux totaux aux arrondis du bon, la ligne avant et après", () => {
    const outcome = deliveredCorrectionOutcomeOf(HT_ORDER, handedOver(HT_ORDER), {
      departing: [{ sku: "CRO", quantity: 6 }],
      adjustments: HT_RULES,
    });

    expect(outcome).toMatchObject({ billableBeforeCents: 2_015, billableAfterCents: 1_593 });
    expect(outcome.lines).toEqual([
      {
        sku: "CRO",
        productName: "Croissant",
        saleUnit: "piece",
        quantityBefore: 10,
        quantityAfter: 6,
        lineTotalBeforeCents: 1_000,
        lineTotalAfterCents: 600,
      },
    ]);
    expect(outcome.source.terms.totalCents).toBe(1_593);
  });

  it("une commande composée en TTC : le total suit les étiquettes de ce qui est parti", () => {
    const outcome = deliveredCorrectionOutcomeOf(EXACT_ORDER, handedOver(EXACT_ORDER), {
      departing: [
        { sku: "BAN", quantity: 1 },
        { sku: "JUS", quantity: 2 },
      ],
      adjustments: EXACT_RULES,
    });

    expect(outcome.billableBeforeCents).toBe(2_100 * 3 + 300 * 2);
    expect(outcome.billableAfterCents).toBe(2_100 + 300 * 2);
    expect(
      outcome.lines.map((line) => [line.sku, line.quantityBefore, line.quantityAfter]),
    ).toEqual([
      ["BAN", 3, 1],
      ["JUS", 2, 2],
    ]);
  });

  it("tout à zéro est refusé : la commande a été remise", () => {
    expect(() =>
      deliveredCorrectionOutcomeOf(HT_ORDER, handedOver(HT_ORDER), {
        departing: [{ sku: "CRO", quantity: 0 }],
        adjustments: HT_RULES,
      }),
    ).toThrow(DeliveredCorrectionRefusedError);
  });

  it("un livré qui est déjà celui du bon est refusé", () => {
    expect(() =>
      deliveredCorrectionOutcomeOf(HT_ORDER, handedOver(HT_ORDER), {
        departing: [{ sku: "CRO", quantity: 10 }],
        adjustments: HT_RULES,
      }),
    ).toThrow(DeliveredCorrectionUnchangedError);
  });

  it("une seconde correction part du bon déjà corrigé", () => {
    const note = handedOver(HT_ORDER);
    const first = deliveredCorrectionOutcomeOf(HT_ORDER, note, {
      departing: [{ sku: "CRO", quantity: 6 }],
      adjustments: HT_RULES,
    });
    note.correctAfterHandover(first.source);

    const second = deliveredCorrectionOutcomeOf(HT_ORDER, note, {
      departing: [{ sku: "CRO", quantity: 8 }],
      adjustments: HT_RULES,
    });

    expect(second.billableBeforeCents).toBe(1_593);
    expect(second.lines[0]).toMatchObject({ quantityBefore: 6, quantityAfter: 8 });
  });
});

describe("sameDeliveredSeen", () => {
  it("compare les deux totaux, et eux seuls", () => {
    const seen = { billableBeforeCents: 2_015, billableAfterCents: 1_593 };

    expect(sameDeliveredSeen(seen, { ...seen })).toBe(true);
    expect(sameDeliveredSeen(seen, { ...seen, billableAfterCents: 1_594 })).toBe(false);
    expect(sameDeliveredSeen(seen, { ...seen, billableBeforeCents: 2_014 })).toBe(false);
  });
});
