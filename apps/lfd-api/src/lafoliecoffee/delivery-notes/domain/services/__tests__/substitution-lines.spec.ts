import type { FrozenOrderAdjustments } from "../../../../orders/domain/ports/shortfall-decision.reader.js";
import {
  bread,
  SUPPLEMENT_ORIGIN,
  supplementDraft,
} from "../../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import type { OrderLineInput } from "../../../../orders/domain/value-objects/order-line.js";
import { DeliveryNote, type DeliveryNoteSource } from "../../entities/delivery-note.js";
import {
  SubstitutionPairsMisalignedError,
  SubstitutionRefusedError,
} from "../../errors/substitution-errors.js";
import type { DeliveryNoteSourceLine } from "../../value-objects/delivery-note-line.js";
import { deliveredCorrectionOutcomeOf } from "../delivered-correction-outcome.js";
import { pairsOf } from "../substitution-lines.js";
import {
  substitutionDepartingOf,
  substitutionOutcomeOf,
  type SubstitutionPricingInput,
} from "../substitution-outcome.js";

/**
 * **Plusieurs articles remplacés en un geste** (`plan-prix-du-remplacement.md`,
 * § 6.2 et 6.9) : un seul prix pour le geste, un seul taux au prix d'origine,
 * chaque remplaçant au taux de SON remplacé, aucun article cité deux fois.
 */

/** Le remplaçant de `bread` : le pain de campagne. */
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

/** Baguettes et cafés, sans remise : deux taux. */
const TWO_RATES: DeliveryNoteSource = {
  ...ORDER,
  lines: [BAGUETTES, COFFEES],
  terms: {
    ...ORDER.terms,
    subtotalCents: 1_000,
    vatShares: [
      { rate: 5.5, amountCents: 28 },
      { rate: 20, amountCents: 100 },
    ],
    vatCents: 128,
    totalCents: 1_128,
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

function codeOf(run: () => unknown): string | null {
  try {
    run();
  } catch (caught: unknown) {
    return caught instanceof SubstitutionRefusedError ? caught.code : "autre";
  }
  return null;
}

/** 4 croissants à 1,00 € HT, TVA 5,5 % — le second article du même taux. */
const CROISSANTS: DeliveryNoteSourceLine = {
  ...BAGUETTES,
  sku: "CRO",
  productName: "Croissant",
  quantity: 4,
  lineTotalCents: 400,
};

/** Baguettes et croissants, au même taux : 9,00 € HT. */
const SAME_RATE: DeliveryNoteSource = {
  ...ORDER,
  lines: [BAGUETTES, CROISSANTS],
  terms: {
    ...ORDER.terms,
    subtotalCents: 900,
    vatShares: [{ rate: 5.5, amountCents: 50 }],
    vatCents: 50,
    totalCents: 950,
  },
};

/** Une brioche, l'autre remplaçant : `bread` sous un autre SKU. */
function brioche(quantity: number, unitCents: number, vatRate = 5.5): OrderLineInput {
  return { ...bread(quantity, unitCents, vatRate), sku: "BRI", productName: "Brioche" };
}

/** Plusieurs lignes remplacées en un geste, sur `order`. */
function substituteLines(
  pricing: SubstitutionPricingInput["pricing"],
  order: DeliveryNoteSource,
  requested: readonly { readonly sku: string; readonly quantity: number; readonly by: string }[],
  replacements: readonly OrderLineInput[],
) {
  const note = DeliveryNote.planFromOrder("dn_origin", order, PLANNED_AT);
  note.handOver(HANDED_OVER_AT, "2030-01-10");
  const before = note.toState();
  const { departing, lines } = substitutionDepartingOf(
    order,
    note,
    requested.map(({ sku, quantity, by }) => ({ replaced: { sku, quantity }, replacementSku: by })),
  );
  const correction = deliveredCorrectionOutcomeOf(order, note, {
    departing,
    adjustments: RULES,
  });
  const outcome = substitutionOutcomeOf(
    correction,
    lines,
    { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft(replacements) },
    { pricing, before, discounts: [] },
  );
  return { ...outcome, departing };
}

describe("plusieurs lignes en un geste (`plan-prix-du-remplacement.md`, § 6.2)", () => {
  it("🔴 au prix d'origine, deux lignes au même taux : la somme ramenée exactement à la base perdue (3,00 € HT)", () => {
    // Le bon perd 2 baguettes et 1 croissant : 3,00 € HT. Les remplaçants coûtent 4,00 + 3,00 €.
    const outcome = substituteLines(
      "as_ordered",
      SAME_RATE,
      [
        { sku: "BAG", quantity: 2, by: BREAD_SKU },
        { sku: "CRO", quantity: 1, by: "BRI" },
      ],
      [bread(2, 200), brioche(1, 300)],
    );

    expect(outcome.supplement.seen.totalHtCents).toBe(300);
    expect(outcome.ceilingCents).toBe(400);
    expect(outcome.departing).toEqual([
      { sku: "BAG", quantity: 3 },
      { sku: "CRO", quantity: 3 },
    ]);
    expect(outcome.replaced.map((article) => article.sku)).toEqual(["BAG", "CRO"]);
  });

  it("🔴 au prix d'origine, des articles remplacés à deux taux sont refusés", () => {
    expect(
      codeOf(() =>
        substituteLines(
          "as_ordered",
          TWO_RATES,
          [
            { sku: "BAG", quantity: 2, by: BREAD_SKU },
            { sku: "CAF", quantity: 1, by: "BRI" },
          ],
          [bread(2, 200), brioche(1, 100, 20)],
        ),
      ),
    ).toBe("delivery_notes.substitution.mixed_vat_rates");
  });

  it("au prix du remplacement, deux taux passent : chaque remplaçant au taux de SON remplacé", () => {
    const outcome = substituteLines(
      "replacement",
      TWO_RATES,
      [
        { sku: "BAG", quantity: 2, by: BREAD_SKU },
        { sku: "CAF", quantity: 1, by: "BRI" },
      ],
      [bread(2, 200), brioche(1, 100, 20)],
    );

    expect(outcome.supplement.seen.totalHtCents).toBe(500);
  });

  it("refuse un remplaçant qui n'a pas le taux de SON remplacé, même présent sur une autre ligne", () => {
    expect(
      codeOf(() =>
        substituteLines(
          "replacement",
          TWO_RATES,
          [
            { sku: "BAG", quantity: 2, by: "BRI" },
            { sku: "CAF", quantity: 1, by: BREAD_SKU },
          ],
          [bread(2, 200), brioche(1, 100, 20)],
        ),
      ),
    ).toBe("delivery_notes.substitution.vat_rate_differs");
  });

  it("refuse un remplaçant qui est l'un des articles remplacés", () => {
    expect(
      codeOf(() =>
        substituteLines(
          "replacement",
          SAME_RATE,
          [
            { sku: "BAG", quantity: 2, by: BREAD_SKU },
            { sku: "CRO", quantity: 1, by: "BAG" },
          ],
          [bread(2, 200), { ...bread(1, 100), sku: "BAG", productName: "Baguette tradition" }],
        ),
      ),
    ).toBe("delivery_notes.substitution.same_article");
  });

  it("refuse un même remplaçant sur deux lignes : additionnez les quantités", () => {
    let message = "";
    try {
      substituteLines(
        "as_ordered",
        SAME_RATE,
        [
          { sku: "BAG", quantity: 2, by: BREAD_SKU },
          { sku: "CRO", quantity: 1, by: BREAD_SKU },
        ],
        [bread(2, 200), bread(1, 200)],
      );
    } catch (caught: unknown) {
      message = caught instanceof SubstitutionRefusedError ? caught.message : "autre";
    }

    expect(message).toContain("Pain de campagne est déjà le remplaçant d'une autre ligne");
    expect(message).toContain("additionnez les quantités");
  });

  it.each([
    ["un même article remplacé sur deux lignes", [2, 1], "BAG"],
    ["une somme qui dépasse le bon (3 + 3 baguettes pour 5)", [3, 3], "BAG"],
  ])("refuse %s : `replaced_not_on_note`", (_label, quantities, sku) => {
    const [first = 0, second = 0] = quantities;
    expect(
      codeOf(() =>
        substituteLines(
          "replacement",
          SAME_RATE,
          [
            { sku, quantity: first, by: BREAD_SKU },
            { sku, quantity: second, by: "BRI" },
          ],
          [bread(first, 200), brioche(second, 300)],
        ),
      ),
    ).toBe("delivery_notes.substitution.replaced_not_on_note");
  });
});

describe("pairsOf — les paires que le lien du complément range", () => {
  const replaced = (sku: string, quantity: number) => ({
    sku,
    productName: sku,
    quantity,
    saleUnit: "piece" as const,
    vatRate: 5.5,
  });
  const line = (sku: string, quantity: number, by: string, byQuantity: number) => ({
    replaced: { sku, quantity },
    replacement: { sku: by, quantity: byQuantity, saleUnit: "piece" as const },
  });

  it("🔴 chaque article remplacé avec le remplaçant de SA ligne, dans l'ordre de la saisie", () => {
    const pairs = pairsOf([replaced("CRO", 10), replaced("RAI", 4)], {
      lines: [line("CRO", 10, "PAC", 8), line("RAI", 4, "CHA", 4)],
    });

    expect(pairs).toEqual([
      {
        replaced: { sku: "CRO", quantity: 10, saleUnit: "piece" },
        replacement: { sku: "PAC", quantity: 8, saleUnit: "piece" },
      },
      {
        replaced: { sku: "RAI", quantity: 4, saleUnit: "piece" },
        replacement: { sku: "CHA", quantity: 4, saleUnit: "piece" },
      },
    ]);
  });

  it("refuse un jugement qui ne suit plus la saisie : les paires seraient fausses", () => {
    expect(() =>
      pairsOf([replaced("RAI", 4), replaced("CRO", 10)], {
        lines: [line("CRO", 10, "PAC", 8), line("RAI", 4, "CHA", 4)],
      }),
    ).toThrow(SubstitutionPairsMisalignedError);
  });
});
