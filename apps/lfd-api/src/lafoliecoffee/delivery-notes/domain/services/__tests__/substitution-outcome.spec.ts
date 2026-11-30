import type { FrozenOrderAdjustments } from "../../../../orders/domain/ports/shortfall-decision.reader.js";
import {
  bread,
  SUPPLEMENT_ORIGIN,
  supplementDraft,
} from "../../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import { DeliveryNote, type DeliveryNoteSource } from "../../entities/delivery-note.js";
import { SubstitutionRefusedError } from "../../errors/substitution-errors.js";
import type { DeliveryNoteSourceLine } from "../../value-objects/delivery-note-line.js";
import { deliveredCorrectionOutcomeOf } from "../delivered-correction-outcome.js";
import {
  sameSubstitutionSeen,
  substitutionDepartingOf,
  substitutionOutcomeOf,
  type SubstitutedLine,
  type SubstitutionPricingInput,
} from "../substitution-outcome.js";

/**
 * **Le remplacement d'un article, en pur** (`le-pointage-et-les-rattrapages.md`, partie 7) : le livré dérivé du bon remis, la correction, puis le
 * complément au prix choisi : ramené au prix commandé (la base HT que la
 * facture perd), au prix du remplacement, ou au plafond d'hier pour une
 * proposition d'avant le choix.
 */

/** Le remplaçant des fixtures : le pain de campagne de `bread`. */
const BREAD_SKU = "PAI-CAMPAGNE";

const PLANNED_AT = new Date(1_000);
const HANDED_OVER_AT = new Date(3_000);

/** 5 baguettes à 1,00 € HT, TVA 5,5 % : 5,28 € TTC. */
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

const RULES: FrozenOrderAdjustments = {
  discounts: [],
  deliveryFee: null,
  freeDelivery: null,
  lateFee: null,
  deliveryVatMode: "standard",
  exact: null,
};

function handedOver(order: DeliveryNoteSource = ORDER): DeliveryNote {
  const note = DeliveryNote.planFromOrder("dn_origin", order, PLANNED_AT);
  note.handOver(HANDED_OVER_AT, "2030-01-10");
  return note;
}

/** Deux baguettes retirées du bon remis, et l'issue de la correction. */
function twoReplaced(order: DeliveryNoteSource = ORDER) {
  const note = handedOver(order);
  const before = note.toState();
  const { departing, lines: replaced } = substitutionDepartingOf(order, note, [
    { replaced: { sku: "BAG", quantity: 2 }, replacementSku: BREAD_SKU },
  ]);
  const correction = deliveredCorrectionOutcomeOf(order, note, { departing, adjustments: RULES });
  const legacy: SubstitutionPricingInput = { pricing: "legacy_ceiling", before, discounts: [] };
  return { departing, replaced, correction, legacy };
}

function codeOf(run: () => unknown): string | null {
  try {
    run();
  } catch (caught: unknown) {
    return caught instanceof SubstitutionRefusedError ? caught.code : "autre";
  }
  return null;
}

describe("substitutionDepartingOf — le livré, l'article remplacé retiré du bon remis", () => {
  it("rend chaque article de la commande à la quantité du bon, l'article remplacé en moins", () => {
    const { departing, replaced } = twoReplaced();

    expect(departing).toEqual([{ sku: "BAG", quantity: 3 }]);
    expect(replaced).toEqual<readonly SubstitutedLine[]>([
      {
        replaced: {
          sku: "BAG",
          productName: "Baguette tradition",
          quantity: 2,
          saleUnit: "piece",
          vatRate: 5.5,
        },
        replacementSku: BREAD_SKU,
      },
    ]);
  });

  it("refuse un article absent du bon remis, ou remplacé au-delà de ce qu'il porte", () => {
    const note = handedOver();

    expect(
      codeOf(() =>
        substitutionDepartingOf(ORDER, note, [
          { replaced: { sku: "PAI", quantity: 1 }, replacementSku: BREAD_SKU },
        ]),
      ),
    ).toBe("delivery_notes.substitution.replaced_not_on_note");
    expect(
      codeOf(() =>
        substitutionDepartingOf(ORDER, note, [
          { replaced: { sku: "BAG", quantity: 6 }, replacementSku: BREAD_SKU },
        ]),
      ),
    ).toBe("delivery_notes.substitution.replaced_not_on_note");
  });
});

describe("substitutionOutcomeOf — une proposition d'avant le choix du prix : le plafond TTC d'hier", () => {
  it("🔴 5 baguettes, 2 remplacées par 2 pains plus chers : la remise de plafond, et le client paie au plus ce qu'il payait", () => {
    const { correction, replaced, legacy } = twoReplaced();

    const outcome = substitutionOutcomeOf(
      correction,
      replaced,
      {
        origin: SUPPLEMENT_ORIGIN,
        draft: supplementDraft([bread(2, 200)]),
      },
      legacy,
    );

    expect(outcome.correction.billableBeforeCents).toBe(528);
    expect(outcome.correction.billableAfterCents).toBe(317);
    // 4,00 € HT de pains, ramenés à 2,00 € HT : 2,11 € TTC, la baisse exacte du bon.
    expect(outcome.ceilingCents).toBe(200);
    expect(outcome.supplement.seen.totalCents).toBe(211);
    expect(outcome.totalAfterCents).toBe(528);
    expect(outcome.totalAfterCents).toBeLessThanOrEqual(outcome.totalBeforeCents);
    expect(outcome.supplement.order.toPersistence().basketDiscounts).toEqual([
      expect.objectContaining({ kind: "ceiling", promotionId: null, amountCents: 200 }),
    ]);
    expect(outcome.seen).toEqual({
      correction: { billableBeforeCents: 528, billableAfterCents: 317 },
      supplement: outcome.supplement.seen,
      ceilingCents: 200,
      pricing: "legacy_ceiling",
    });
  });

  it("un remplaçant moins cher : aucune remise, il est facturé à son prix", () => {
    const { correction, replaced, legacy } = twoReplaced();

    const outcome = substitutionOutcomeOf(
      correction,
      replaced,
      {
        origin: SUPPLEMENT_ORIGIN,
        draft: supplementDraft([bread(2, 80)]),
      },
      legacy,
    );

    expect(outcome.ceilingCents).toBe(0);
    expect(outcome.supplement.order.toPersistence().basketDiscounts).toEqual([]);
    expect(outcome.supplement.seen.totalCents).toBe(169);
    expect(outcome.totalAfterCents).toBe(317 + 169);
  });

  it.each([
    ["un remplaçant à un autre taux de TVA", [bread(2, 200, 20)], "vat_rate_differs"],
    [
      "le remplaçant qui est l'article remplacé",
      [{ ...bread(2, 100), sku: "BAG" }],
      "same_article",
    ],
  ])("refuse %s", (_label, lines, kind) => {
    const { correction, replaced, legacy } = twoReplaced();

    expect(
      codeOf(() =>
        substitutionOutcomeOf(
          correction,
          replaced,
          {
            origin: SUPPLEMENT_ORIGIN,
            draft: supplementDraft(lines),
          },
          legacy,
        ),
      ),
    ).toBe(`delivery_notes.substitution.${kind}`);
  });

  it("refuse un remplacement qui ne baisse pas le bon : rien à quoi ramener le remplaçant", () => {
    const free: DeliveryNoteSource = {
      ...ORDER,
      lines: [{ ...BAGUETTES, unitPriceMillicents: 0, lineTotalCents: 0 }],
      terms: { ...ORDER.terms, subtotalCents: 0, vatShares: [], vatCents: 0, totalCents: 0 },
    };
    const { correction, replaced, legacy } = twoReplaced(free);

    expect(
      codeOf(() =>
        substitutionOutcomeOf(
          correction,
          replaced,
          {
            origin: SUPPLEMENT_ORIGIN,
            draft: supplementDraft([bread(2)]),
          },
          legacy,
        ),
      ),
    ).toBe("delivery_notes.substitution.no_drop");
  });
});

describe("sameSubstitutionSeen", () => {
  it("compare la correction, le complément, le plafond et le prix", () => {
    const { correction, replaced, legacy } = twoReplaced();
    const { seen } = substitutionOutcomeOf(
      correction,
      replaced,
      {
        origin: SUPPLEMENT_ORIGIN,
        draft: supplementDraft([bread(2, 200)]),
      },
      legacy,
    );

    expect(sameSubstitutionSeen(seen, { ...seen })).toBe(true);
    expect(sameSubstitutionSeen(seen, { ...seen, ceilingCents: seen.ceilingCents + 1 })).toBe(
      false,
    );
    expect(
      sameSubstitutionSeen(seen, {
        ...seen,
        correction: { ...seen.correction, billableAfterCents: 1 },
      }),
    ).toBe(false);
    expect(
      sameSubstitutionSeen(seen, { ...seen, supplement: { ...seen.supplement, totalCents: 1 } }),
    ).toBe(false);
    expect(sameSubstitutionSeen(seen, { ...seen, pricing: "as_ordered" })).toBe(false);
  });
});
