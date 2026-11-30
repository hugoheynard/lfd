import {
  firstPairOf,
  SupplementLink,
  SupplementLinkSubstitutionError,
  type SupplementLinkState,
} from "../supplement-link.js";

/**
 * Le lien d'un remplacement d'article (`le-pointage-et-les-rattrapages.md`, partie 7) : ce qu'il remplace et la correction du bon d'origine, tous
 * ensemble pour `substitution`, aucun pour `supplement` — la règle même du
 * CHECK `order_supplement_substitution_shape`.
 */

const BAGUETTE_FOR_BREAD = {
  replaced: { sku: "BAG", quantity: 2, saleUnit: "piece" as const },
  replacement: { sku: "PAIN", quantity: 2, saleUnit: "piece" as const },
};

const SUBSTITUTION = {
  pairs: [BAGUETTE_FOR_BREAD],
  correctionId: "cor_1",
};

const STATE: SupplementLinkState = {
  orderId: "ord_supplement",
  originOrderId: "ord_origin",
  kind: "substitution",
  proposalId: "prop_1",
  recordedByStaffId: "staff_1",
  recordedAt: new Date(1_000),
  reasonCode: "substitution_not_declared",
  reason: "Article remplacé non saisi",
  substitution: SUBSTITUTION,
};

describe("SupplementLink — un remplacement", () => {
  it("garde ce qu'il remplace et la correction qu'il nomme", () => {
    expect(SupplementLink.record(STATE).state.substitution).toEqual(STATE.substitution);
  });

  it("garde ses paires dans l'ordre de la saisie, et nomme la première", () => {
    const second = {
      replaced: { sku: "CRO", quantity: 4, saleUnit: "piece" as const },
      replacement: { sku: "PAC", quantity: 4, saleUnit: "piece" as const },
    };
    const link = SupplementLink.record({
      ...STATE,
      substitution: { ...SUBSTITUTION, pairs: [BAGUETTE_FOR_BREAD, second] },
    });

    expect(link.state.substitution?.pairs).toEqual([BAGUETTE_FOR_BREAD, second]);
    expect(firstPairOf(SUBSTITUTION)).toEqual(BAGUETTE_FOR_BREAD);
  });

  it.each<readonly [string, SupplementLinkState]>([
    ["un remplacement sans ce qu'il remplace", { ...STATE, substitution: undefined }],
    ["un remplacement sans paire", { ...STATE, substitution: { ...SUBSTITUTION, pairs: [] } }],
    [
      "une quantité remplacée nulle",
      {
        ...STATE,
        substitution: {
          ...SUBSTITUTION,
          pairs: [
            { ...BAGUETTE_FOR_BREAD, replaced: { ...BAGUETTE_FOR_BREAD.replaced, quantity: 0 } },
          ],
        },
      },
    ],
    [
      "un remplaçant sans SKU",
      {
        ...STATE,
        substitution: {
          ...SUBSTITUTION,
          pairs: [
            { ...BAGUETTE_FOR_BREAD, replacement: { ...BAGUETTE_FOR_BREAD.replacement, sku: " " } },
          ],
        },
      },
    ],
    [
      "un remplacement sans correction",
      { ...STATE, substitution: { ...SUBSTITUTION, correctionId: "" } },
    ],
    ["un complément qui nommerait un remplacement", { ...STATE, kind: "supplement" }],
  ])("refuse %s", (_label, state) => {
    expect(() => SupplementLink.record(state)).toThrow(SupplementLinkSubstitutionError);
  });
});
