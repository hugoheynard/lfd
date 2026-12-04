import { ADJUSTMENT_DRAFT_GESTURES } from "../accounting-adjustment-draft.js";
import { ADJUSTMENT_PROPOSAL_GESTURES } from "../accounting-adjustment-proposal.js";
import {
  deliveredCorrectionDraftPayloadSchema,
  saveDeliveredCorrectionDraftPayloadSchema,
} from "../accounting-delivered-correction-draft.js";
import {
  saveSupplementDraftPayloadSchema,
  SUPPLEMENT_DRAFT_LINES_MAX,
  supplementDraftPayloadSchema,
} from "../accounting-delivered-supplement-draft.js";
import { MAX_ORDER_LINES } from "../order.js";

/**
 * Les brouillons de « Corriger le livré » et de « Des articles en plus » : ils
 * rangent une saisie incomplète, jamais une valeur mal formée.
 */

describe("ADJUSTMENT_DRAFT_GESTURES", () => {
  it("ne nomme que des gestes de proposition, sans l'annulation constatée", () => {
    expect(ADJUSTMENT_DRAFT_GESTURES.every((g) => ADJUSTMENT_PROPOSAL_GESTURES.includes(g))).toBe(
      true,
    );
    expect(ADJUSTMENT_DRAFT_GESTURES).not.toContain("observed_cancellation");
  });
});

describe("deliveredCorrectionDraftPayloadSchema — des écarts au bon", () => {
  it("admet une saisie vide, un écart, et un champ vidé (`null`)", () => {
    const draft = {
      changes: [
        { sku: "CRO", quantity: 3 },
        { sku: "PAI", quantity: 0 },
        { sku: "CHA", quantity: null },
      ],
      reasonCode: "shortfall_not_declared",
      reason: "écrasés",
    };
    expect(deliveredCorrectionDraftPayloadSchema.parse({})).toEqual({});
    expect(deliveredCorrectionDraftPayloadSchema.parse(draft)).toEqual(draft);
  });

  it("🔴 une commande de MAX_ORDER_LINES lignes s'enregistre, une de plus non", () => {
    const changesOf = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ sku: `SKU-${String(index)}`, quantity: 1 }));
    expect(
      deliveredCorrectionDraftPayloadSchema.safeParse({ changes: changesOf(MAX_ORDER_LINES) })
        .success,
    ).toBe(true);
    expect(
      deliveredCorrectionDraftPayloadSchema.safeParse({ changes: changesOf(MAX_ORDER_LINES + 1) })
        .success,
    ).toBe(false);
  });

  it.each([
    ["une quantité négative", { changes: [{ sku: "CRO", quantity: -1 }] }],
    ["une quantité décimale", { changes: [{ sku: "CRO", quantity: 1.5 }] }],
    ["un écart sans article", { changes: [{ quantity: 2 }] }],
    ["un écart sans quantité ni `null`", { changes: [{ sku: "CRO" }] }],
    ["un SKU vide", { changes: [{ sku: "  ", quantity: 1 }] }],
    ["un motif d'un autre geste", { reasonCode: "surplus_not_declared" }],
    ["un champ inconnu", { departing: [] }],
  ])("refuse %s", (_case, draft) => {
    expect(deliveredCorrectionDraftPayloadSchema.safeParse(draft).success).toBe(false);
  });

  it("l'enveloppe : révision 0 admise, négative refusée", () => {
    expect(
      saveDeliveredCorrectionDraftPayloadSchema.safeParse({ revision: 0, payload: {} }).success,
    ).toBe(true);
    expect(
      saveDeliveredCorrectionDraftPayloadSchema.safeParse({ revision: -1, payload: {} }).success,
    ).toBe(false);
  });
});

describe("supplementDraftPayloadSchema — des lignes à moitié saisies", () => {
  it("admet une saisie vide, une ligne vide, une ligne complète", () => {
    const draft = {
      lines: [{}, { sku: "CRO" }, { sku: "CHA", quantity: 3, saleUnit: "piece" }],
      reasonCode: "surplus_not_declared",
    };
    expect(supplementDraftPayloadSchema.parse({})).toEqual({});
    expect(supplementDraftPayloadSchema.parse(draft)).toEqual(draft);
  });

  it("refuse plus de lignes que la borne", () => {
    const lines = Array.from({ length: SUPPLEMENT_DRAFT_LINES_MAX + 1 }, () => ({}));
    expect(supplementDraftPayloadSchema.safeParse({ lines }).success).toBe(false);
  });

  it.each([
    ["une quantité nulle", { lines: [{ quantity: 0 }] }],
    ["une quantité décimale", { lines: [{ quantity: 1.5 }] }],
    ["un SKU vide", { lines: [{ sku: " " }] }],
    ["une unité inconnue", { lines: [{ saleUnit: "kg" }] }],
    ["un motif d'un autre geste", { reasonCode: "shortfall_not_declared" }],
    ["une option (hors v1)", { lines: [{ sku: "CRO", optionChoices: [] }] }],
  ])("refuse %s", (_case, draft) => {
    expect(supplementDraftPayloadSchema.safeParse(draft).success).toBe(false);
  });

  it("l'enveloppe : révision 0 admise, négative refusée", () => {
    expect(saveSupplementDraftPayloadSchema.safeParse({ revision: 0, payload: {} }).success).toBe(
      true,
    );
    expect(saveSupplementDraftPayloadSchema.safeParse({ revision: -1, payload: {} }).success).toBe(
      false,
    );
  });
});
