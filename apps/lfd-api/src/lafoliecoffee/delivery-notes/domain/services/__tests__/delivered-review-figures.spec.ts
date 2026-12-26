import type { SupplementLine } from "../../../../orders/supplement/domain/services/supplement-outcome.js";
import { DeliveredReviewUnpricedLineError } from "../../errors/delivered-review-errors.js";
import type { DeliveryNoteLineState } from "../../value-objects/delivery-note-line.js";
import {
  deliveredReviewFiguresOf,
  type DeliveredReviewFiguresInput,
} from "../delivered-review-figures.js";
import type { DeliveredReviewRequest } from "../delivered-review-lines.js";

/** 35 croissants à 0,34 € HT, 10 pains au chocolat à 0,45 € HT. */
const CROISSANTS: DeliveryNoteLineState = {
  sku: "CRO",
  productName: "Croissant",
  unitPriceMillicents: 34_000,
  vatRate: 5.5,
  quantity: 35,
  saleUnit: "piece",
  lineTotalCents: 1_190,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pickupDiscountEligible: true,
};
const CHOCOLATINES: DeliveryNoteLineState = {
  ...CROISSANTS,
  sku: "PAC",
  productName: "Pain au chocolat",
  unitPriceMillicents: 45_000,
  quantity: 10,
  lineTotalCents: 450,
};

/** 25 baguettes tradition à 1,10 € HT, et 2 chaussons à 0,95 € HT, au prix du complément. */
const BAGUETTES: SupplementLine = {
  sku: "BAG",
  productName: "Baguette tradition",
  saleUnit: "piece",
  quantity: 25,
  unitPriceMillicents: 110_000,
  vatRate: 5.5,
  lineTotalCents: 2_750,
};
const CHAUSSONS: SupplementLine = {
  ...BAGUETTES,
  sku: "CHA",
  productName: "Chausson aux pommes",
  quantity: 2,
  unitPriceMillicents: 95_000,
  lineTotalCents: 190,
};

const EMPTY: DeliveredReviewRequest = {
  corrections: [],
  replacements: [],
  extras: [],
  replacementPricing: null,
};

function figuresOf(overrides: Partial<DeliveredReviewFiguresInput>) {
  return deliveredReviewFiguresOf({
    reference: "ORD-1159",
    request: EMPTY,
    ordered: new Map([
      ["CRO", 35],
      ["PAC", 10],
    ]),
    noteLines: [CROISSANTS, CHOCOLATINES],
    supplementLines: [],
    invoiced: { beforeCents: 1_640, afterCents: 1_640 },
    ...overrides,
  });
}

const REPLACED = (originalKept: boolean): DeliveredReviewRequest["replacements"][number] => ({
  replaced: { sku: "PAC", quantity: 10 },
  originalKept,
  pricing: null,
  replacement: { sku: "BAG", quantity: 25, saleUnit: "piece" },
});

describe("deliveredReviewFiguresOf — les chiffres HT de la revue", () => {
  it("chiffre l'écart de quantité au prix de la ligne, et la synthèse le dit", () => {
    const figures = figuresOf({
      request: { ...EMPTY, corrections: [{ sku: "CRO", delivered: 31 }] },
      invoiced: { beforeCents: 1_640, afterCents: 1_504 },
    });

    expect(figures.lines[0]).toMatchObject({
      unitPriceMillicents: 34_000,
      effectCents: -136,
      ledger: [{ kind: "quantity", quantityBefore: 35, quantityAfter: 31, amountCents: -136 }],
    });
    expect(figures.lines[1]).toMatchObject({ effectCents: 0, ledger: [], replacement: null });
    expect(figures.changes).toEqual([
      {
        kind: "quantity",
        sku: "CRO",
        productName: "Croissant",
        quantityBefore: 35,
        quantityAfter: 31,
        amountCents: -136,
      },
    ]);
    expect(figures).toMatchObject({ diffCents: -136, remainderCents: 0 });
  });

  it("un remplacement repris au prix du remplaçant : originaux non facturés, remplaçants à leur prix", () => {
    const figures = figuresOf({
      request: { ...EMPTY, replacements: [REPLACED(false)], replacementPricing: "replacement" },
      supplementLines: [BAGUETTES],
      invoiced: { beforeCents: 1_640, afterCents: 3_940 },
    });

    expect(figures.lines[1]?.replacement).toEqual({
      sku: "BAG",
      productName: "Baguette tradition",
      saleUnit: "piece",
      quantity: 25,
      unitPriceMillicents: 110_000,
      originalKept: false,
      missingQuantity: 10,
      asOrderedCents: 450,
      atReplacementPriceCents: 2_750,
    });
    expect(figures.lines[1]?.ledger.map((entry) => [entry.kind, entry.amountCents])).toEqual([
      ["not_invoiced", -450],
      ["replacement", 2_750],
    ]);
    expect(figures.changes).toEqual([
      expect.objectContaining({ kind: "replacement", replacedQuantity: 10, amountCents: 2_300 }),
    ]);
    expect(figures.remainderCents).toBe(0);
  });

  it("au prix d'origine, les remplaçants valent ce que coûtaient les originaux : l'effet est nul", () => {
    const figures = figuresOf({
      request: { ...EMPTY, replacements: [REPLACED(false)], replacementPricing: "as_ordered" },
      supplementLines: [BAGUETTES],
    });

    expect(figures.lines[1]?.effectCents).toBe(0);
    expect(figures.lines[1]?.ledger).toContainEqual(
      expect.objectContaining({ kind: "replacement", pricing: "as_ordered", amountCents: 450 }),
    );
  });

  it("des originaux gardés : seuls les remplaçants s'ajoutent", () => {
    const figures = figuresOf({
      request: { ...EMPTY, replacements: [REPLACED(true)], replacementPricing: "replacement" },
      supplementLines: [BAGUETTES],
      invoiced: { beforeCents: 1_640, afterCents: 4_390 },
    });

    expect(figures.lines[1]?.ledger).toEqual([
      expect.objectContaining({
        kind: "replacement",
        originalKept: true,
        pricing: null,
        amountCents: 2_750,
      }),
    ]);
    expect(figures.lines[1]?.replacement).toMatchObject({ missingQuantity: 0, asOrderedCents: 0 });
  });

  it("un article en plus porte son prix ; la part que la facture ne range sur aucune ligne est dite", () => {
    const figures = figuresOf({
      request: { ...EMPTY, extras: [{ sku: "CHA", quantity: 2, saleUnit: "piece" }] },
      supplementLines: [CHAUSSONS],
      // Une remise de panier rejouée sur le complément : 10 c de moins.
      invoiced: { beforeCents: 1_640, afterCents: 1_820 },
    });

    expect(figures.extras).toEqual([
      expect.objectContaining({
        sku: "CHA",
        quantity: 2,
        unitPriceMillicents: 95_000,
        effectCents: 190,
      }),
    ]);
    expect(figures.changes).toEqual([
      {
        kind: "extra",
        sku: "CHA",
        productName: "Chausson aux pommes",
        quantity: 2,
        amountCents: 190,
      },
      {
        kind: "customer_discount",
        label: "Remise du client, recalculée sur le nouveau montant",
        amountCents: -10,
      },
    ]);
    expect(figures).toMatchObject({ diffCents: 180, remainderCents: -10 });
  });

  it("un article remplacé tient en UNE entrée de synthèse : livré, manquants, remplaçant, l'effet de sa ligne", () => {
    // Revue résolue : 35 commandés, 31 partis, les 4 manquants déduits ; un
    // bon remis à 33 se relève au commandé avant que les manquants en sortent.
    const figures = figuresOf({
      request: {
        ...EMPTY,
        corrections: [{ sku: "CRO", delivered: 35 }],
        replacements: [
          {
            replaced: { sku: "CRO", quantity: 4 },
            originalKept: false,
            pricing: null,
            replacement: { sku: "CHA", quantity: 2, saleUnit: "piece" },
          },
        ],
        replacementPricing: "replacement",
      },
      noteLines: [{ ...CROISSANTS, quantity: 33, lineTotalCents: 1_122 }, CHOCOLATINES],
      supplementLines: [CHAUSSONS],
      invoiced: { beforeCents: 1_572, afterCents: 1_694 },
    });

    expect(figures.lines[0]).toMatchObject({
      orderedQuantity: 35,
      deliveredQuantity: 31,
      missingQuantity: 4,
    });
    expect(figures.changes).toEqual([
      {
        kind: "replacement",
        sku: "CRO",
        productName: "Croissant",
        orderedQuantity: 35,
        deliveredQuantity: 31,
        missingQuantity: 4,
        replacedQuantity: 4,
        unreplacedQuantity: 0,
        originalKept: false,
        replacementSku: "CHA",
        replacementName: "Chausson aux pommes",
        replacementQuantity: 2,
        amountCents: figures.lines[0]?.effectCents,
      },
    ]);
    expect(figures.changes.some((change) => change.kind === "quantity")).toBe(false);
  });

  it("des manquants en partie remplacés : les autres sont non livrés, et la ligne le dit", () => {
    // Revue résolue : 35 commandés, 31 partis, 2 des 4 manquants remplacés.
    const figures = figuresOf({
      request: {
        ...EMPTY,
        corrections: [{ sku: "CRO", delivered: 33 }],
        replacements: [
          {
            replaced: { sku: "CRO", quantity: 2 },
            originalKept: false,
            pricing: null,
            replacement: { sku: "CHA", quantity: 2, saleUnit: "piece" },
          },
        ],
        replacementPricing: "replacement",
      },
      supplementLines: [CHAUSSONS],
      invoiced: { beforeCents: 1_640, afterCents: 1_694 },
    });

    expect(figures.lines[0]).toMatchObject({
      orderedQuantity: 35,
      deliveredQuantity: 31,
      missingQuantity: 4,
      replacedQuantity: 2,
      unreplacedQuantity: 2,
    });
    expect(figures.changes).toHaveLength(1);
    expect(figures.changes[0]).toMatchObject({
      kind: "replacement",
      unreplacedQuantity: 2,
      amountCents: figures.lines[0]?.effectCents,
    });
  });

  it("refuse de chiffrer un article en plus que le complément ne porte pas", () => {
    expect(() =>
      figuresOf({
        request: { ...EMPTY, extras: [{ sku: "CHA", quantity: 2, saleUnit: "piece" }] },
      }),
    ).toThrow(DeliveredReviewUnpricedLineError);
  });
});

const CROISSANT_CENTS = 34;

/** Payé et offert (`plan-une-seule-bouteille.md`, § 3) : les montants ne comptent que le payé. */
describe("un article payé et offert", () => {
  const PAID = { ...CROISSANTS, quantity: 2, lineTotalCents: 2 * CROISSANT_CENTS, gift: false };
  const GIVEN = {
    ...CROISSANTS,
    quantity: 3,
    unitPriceMillicents: 0,
    lineTotalCents: 0,
    gift: true,
  };
  const mixed = (request: Partial<DeliveredReviewRequest>) =>
    figuresOf({
      request: { ...EMPTY, ...request },
      ordered: new Map([["CRO", 5]]),
      orderedShares: new Map([["CRO", { paid: 2, offered: 3 }]]),
      noteLines: [PAID, GIVEN],
    }).lines[0];

  it("🔴 un manque parmi les offerts ne vaut rien ; au-delà, il vaut le payé", () => {
    expect(mixed({ corrections: [{ sku: "CRO", delivered: 3 }] })).toMatchObject({
      orderedQuantity: 5,
      deliveredQuantity: 3,
      offeredQuantity: 1,
      effectCents: 0,
    });
    expect(mixed({ corrections: [{ sku: "CRO", delivered: 1 }] })).toMatchObject({
      offeredQuantity: 0,
      effectCents: -CROISSANT_CENTS,
    });
  });

  it("intact : 2 au prix de la commande, 3 offerts", () => {
    expect(mixed({})).toMatchObject({
      deliveredQuantity: 5,
      offeredQuantity: 3,
      orderPriceQuantity: 2,
      orderPriceCents: 2 * CROISSANT_CENTS,
      effectCents: 0,
    });
  });
});
