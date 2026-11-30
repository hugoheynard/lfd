import type { FrozenBasketDiscount } from "../../../../orders/domain/services/frozen-basket-discounts.js";
import type { FrozenOrderAdjustments } from "../../../../orders/domain/ports/shortfall-decision.reader.js";
import {
  bread,
  SUPPLEMENT_ORIGIN,
  supplementDraft,
} from "../../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import type { OrderLineInput } from "../../../../orders/domain/value-objects/order-line.js";
import { DeliveryNote, type DeliveryNoteSource } from "../../entities/delivery-note.js";
import { SubstitutionRefusedError } from "../../errors/substitution-errors.js";
import type { DeliveryNoteSourceLine } from "../../value-objects/delivery-note-line.js";
import { deliveredCorrectionOutcomeOf } from "../delivered-correction-outcome.js";
import {
  substitutionDepartingOf,
  substitutionOutcomeOf,
  type SubstitutionPricingInput,
} from "../substitution-outcome.js";

/**
 * **Le prix du remplaçant** (`plan-prix-du-remplacement.md`, § 2.3 et 2.5) :
 * « au prix d'origine », le complément rend exactement la base HT que la
 * facture du mois perd sur le taux du remplacé — jamais plus, ou refusé ;
 * « au prix du remplacement », le prix réel, sans plafond.
 */

/** Le remplaçant des fixtures : le pain de campagne de `bread`. */
const BREAD_SKU = "PAI-CAMPAGNE";

const PLANNED_AT = new Date(1_000);
const HANDED_OVER_AT = new Date(3_000);

/** 5 baguettes à 1,00 € HT, TVA 5,5 %. */
const BAGUETTES: DeliveryNoteSourceLine = {
  sku: "BAG",
  productName: "Baguette tradition",
  unitPriceMillicents: 100_000,
  vatRate: 5.5,
  quantity: 5,
  saleUnit: "piece",
  lineTotalCents: 500,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pickupDiscountEligible: true,
};

/** 5 cafés à 1,00 € HT, TVA 20 %. */
const COFFEES: DeliveryNoteSourceLine = {
  ...BAGUETTES,
  sku: "CAF",
  productName: "Café",
  vatRate: 20,
};

const ORDER: DeliveryNoteSource = {
  orderId: "ord_origin",
  orderNumber: "ORD-1042",
  lines: [BAGUETTES],
  terms: {
    subtotalCents: 500,
    ttcTerms: null,
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryVatMode: "standard",
    lateFeeCents: 0,
    lateFeeAdjustment: null,
    vatShares: [{ rate: 5.5, amountCents: 28 }],
    vatCents: 28,
    totalCents: 528,
  },
};

function discountOf(adjustment: FrozenBasketDiscount["adjustment"]): FrozenBasketDiscount {
  return {
    orderDiscountId: "od_1",
    promotionId: "promo_1",
    adjustment,
    label: "Remise",
    coveredSkus: null,
  };
}

/** −10 % sur le panier : 50 c de remise, une base de 4,50 €. */
const TEN_PERCENT = discountOf({ mode: "percent", bp: 1_000 });

const DISCOUNTED: DeliveryNoteSource = {
  ...ORDER,
  terms: {
    ...ORDER.terms,
    discountCents: 50,
    vatShares: [{ rate: 5.5, amountCents: 25 }],
    vatCents: 25,
    totalCents: 475,
  },
};

/** Baguettes et cafés, une remise fixe d'1,00 € répartie sur les deux taux. */
const TWO_RATES: DeliveryNoteSource = {
  ...ORDER,
  lines: [BAGUETTES, COFFEES],
  terms: {
    ...ORDER.terms,
    subtotalCents: 1_000,
    discountCents: 100,
    vatShares: [
      { rate: 5.5, amountCents: 25 },
      { rate: 20, amountCents: 90 },
    ],
    vatCents: 115,
    totalCents: 1_015,
  },
};

function rulesOf(discounts: readonly FrozenBasketDiscount[]): FrozenOrderAdjustments {
  return {
    discounts,
    deliveryFee: null,
    freeDelivery: null,
    lateFee: null,
    deliveryVatMode: "standard",
    exact: null,
  };
}

/** Deux baguettes remplacées par `lines`, au prix `pricing`. */
function substitute(
  pricing: SubstitutionPricingInput["pricing"],
  lines: readonly OrderLineInput[],
  options: {
    readonly order?: DeliveryNoteSource;
    readonly discounts?: readonly FrozenBasketDiscount[];
  } = {},
) {
  const order = options.order ?? ORDER;
  const discounts = options.discounts ?? [];
  const note = DeliveryNote.planFromOrder("dn_origin", order, PLANNED_AT);
  note.handOver(HANDED_OVER_AT, "2030-01-10");
  const before = note.toState();
  const { departing, lines: replaced } = substitutionDepartingOf(order, note, [
    { replaced: { sku: "BAG", quantity: 2 }, replacementSku: BREAD_SKU },
  ]);
  const correction = deliveredCorrectionOutcomeOf(order, note, {
    departing,
    adjustments: rulesOf(discounts),
  });
  return substitutionOutcomeOf(
    correction,
    replaced,
    { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft(lines) },
    { pricing, before, discounts },
  );
}

function codeOf(run: () => unknown): string | null {
  try {
    run();
  } catch (caught: unknown) {
    return caught instanceof SubstitutionRefusedError ? caught.code : "autre";
  }
  return null;
}

describe("au prix de l'article d'origine — la base HT que la facture perd, au centime", () => {
  it("🔴 un remplaçant plus cher est ramené exactement à la base perdue : 2,00 € HT", () => {
    const outcome = substitute("as_ordered", [bread(2, 200)]);

    // Le bon perd 2 × 1,00 € HT ; les pains coûtent 4,00 € HT, ramenés à 2,00 €.
    expect(outcome.ceilingCents).toBe(200);
    expect(outcome.supplement.seen.totalHtCents).toBe(200);
    expect(outcome.supplement.order.toPersistence().basketDiscounts).toEqual([
      expect.objectContaining({ kind: "ceiling", amountCents: 200 }),
    ]);
    expect(outcome.seen.pricing).toBe("as_ordered");
  });

  it("un remplaçant moins cher n'est pas ramené : le client paie moins", () => {
    const outcome = substitute("as_ordered", [bread(2, 80)]);

    expect(outcome.ceilingCents).toBe(0);
    expect(outcome.supplement.seen.totalHtCents).toBe(160);
    expect(outcome.totalAfterCents).toBeLessThan(outcome.totalBeforeCents);
  });

  it("un remplaçant au même prix : aucune remise, la même base", () => {
    const outcome = substitute("as_ordered", [bread(2, 100)]);

    expect(outcome.ceilingCents).toBe(0);
    expect(outcome.supplement.seen.totalHtCents).toBe(200);
  });

  it("des quantités différentes : 3 pains à 0,90 € pour 2 baguettes, ramenés à 2,00 € HT", () => {
    const outcome = substitute("as_ordered", [bread(3, 90)]);

    expect(outcome.ceilingCents).toBe(70);
    expect(outcome.supplement.seen.totalHtCents).toBe(200);
  });

  it("avec une remise de panier : la cible est nette de la remise (4,50 € → 2,70 €, soit 1,80 €)", () => {
    const outcome = substitute("as_ordered", [bread(2, 200)], {
      order: DISCOUNTED,
      discounts: [TEN_PERCENT],
    });

    expect(outcome.correction.source.terms.discountCents).toBe(30);
    expect(outcome.supplement.seen.totalHtCents).toBe(180);
  });

  it("refuse quand la base d'un autre taux bouge (une remise fixe répartie sur deux taux)", () => {
    expect(
      codeOf(() =>
        substitute("as_ordered", [bread(2, 200)], {
          order: TWO_RATES,
          discounts: [discountOf({ mode: "amount", cents: 100 })],
        }),
      ),
    ).toBe("delivery_notes.substitution.other_rate_moves");
  });

  it("refuse une cible nulle : retirer l'article ne baisse pas la facture", () => {
    const free: DeliveryNoteSource = {
      ...ORDER,
      lines: [{ ...BAGUETTES, unitPriceMillicents: 0, lineTotalCents: 0 }],
      terms: { ...ORDER.terms, subtotalCents: 0, vatShares: [], vatCents: 0, totalCents: 0 },
    };

    expect(codeOf(() => substitute("as_ordered", [bread(2)], { order: free }))).toBe(
      "delivery_notes.substitution.no_target",
    );
  });

  it("refuse une commande sans société (bon composé au TTC)", () => {
    const note = DeliveryNote.planFromOrder("dn_origin", ORDER, PLANNED_AT);
    note.handOver(HANDED_OVER_AT, "2030-01-10");
    const state = note.toState();
    const { departing, lines: replaced } = substitutionDepartingOf(ORDER, note, [
      { replaced: { sku: "BAG", quantity: 2 }, replacementSku: BREAD_SKU },
    ]);
    const correction = deliveredCorrectionOutcomeOf(ORDER, note, {
      departing,
      adjustments: rulesOf([]),
    });
    const exactTerms =
      state.terms === null
        ? null
        : {
            ...state.terms,
            ttcTerms: { discountCents: 0, voucherCents: 0, deliveryFeeCents: 0, byRate: null },
          };

    expect(
      codeOf(() =>
        substitutionOutcomeOf(
          correction,
          replaced,
          { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft([bread(2, 200)]) },
          { pricing: "as_ordered", before: { ...state, terms: exactTerms }, discounts: [] },
        ),
      ),
    ).toBe("delivery_notes.substitution.without_company");
  });

  it("garde les refus du remplaçant : un autre taux de TVA", () => {
    expect(codeOf(() => substitute("as_ordered", [bread(2, 200, 20)]))).toBe(
      "delivery_notes.substitution.vat_rate_differs",
    );
  });
});

describe("au prix de l'article de remplacement — le prix réel, sans plafond", () => {
  it("🔴 un remplaçant plus cher est facturé à son prix : le client paie plus qu'avant", () => {
    const outcome = substitute("replacement", [bread(2, 200)]);

    expect(outcome.ceilingCents).toBe(0);
    expect(outcome.supplement.seen.totalHtCents).toBe(400);
    expect(outcome.supplement.order.toPersistence().basketDiscounts).toEqual([]);
    expect(outcome.totalAfterCents).toBeGreaterThan(outcome.totalBeforeCents);
    expect(outcome.seen.pricing).toBe("replacement");
  });

  it("n'exige pas que le bon baisse : une baguette offerte se remplace quand même", () => {
    const free: DeliveryNoteSource = {
      ...ORDER,
      lines: [{ ...BAGUETTES, unitPriceMillicents: 0, lineTotalCents: 0 }],
      terms: { ...ORDER.terms, subtotalCents: 0, vatShares: [], vatCents: 0, totalCents: 0 },
    };

    expect(
      substitute("replacement", [bread(2)], { order: free }).supplement.seen.totalHtCents,
    ).toBe(400);
  });
});
