import {
  SupplementLink,
  SupplementLinkSubstitutionError,
  type SupplementLinkState,
} from "../supplement-link.js";

/**
 * Le lien d'un remplacement d'article (`plan-pointage-avant-facture.md`,
 * § 35, partie 7) : ce qu'il remplace et la correction du bon d'origine, tous
 * ensemble pour `substitution`, aucun pour `supplement` — la règle même du
 * CHECK `order_supplement_substitution_shape`.
 */

const SUBSTITUTION = {
  replacedSku: "BAG",
  replacedQuantity: 2,
  replacedSaleUnit: "piece" as const,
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

  it.each([
    ["un remplacement sans ce qu'il remplace", { ...STATE, substitution: undefined }],
    [
      "une quantité remplacée nulle",
      { ...STATE, substitution: { ...SUBSTITUTION, replacedQuantity: 0 } },
    ],
    [
      "un remplacement sans correction",
      { ...STATE, substitution: { ...SUBSTITUTION, correctionId: "" } },
    ],
    ["un complément qui nommerait un remplacement", { ...STATE, kind: "supplement" as const }],
  ])("refuse %s", (_label, state) => {
    expect(() => SupplementLink.record(state)).toThrow(SupplementLinkSubstitutionError);
  });
});
