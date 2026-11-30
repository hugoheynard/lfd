import {
  saveSubstitutionDraftPayloadSchema,
  SUBSTITUTION_DRAFT_LINES_MAX,
  substitutionDraftPayloadSchema,
} from "../accounting-substitution-draft.js";
import { proposeSubstitutionPayloadSchema } from "../accounting-substitution.js";

/**
 * Le brouillon d'« Un article remplacé » (`plan-prix-du-remplacement.md`,
 * § 6.5) : il range une saisie incomplète, jamais une valeur mal formée.
 */

describe("substitutionDraftPayloadSchema — souple sur l'absence", () => {
  it("admet un brouillon vide", () => {
    expect(substitutionDraftPayloadSchema.parse({})).toEqual({});
  });

  it("admet une ligne sans remplaçant, sans prix ni motif", () => {
    const draft = { lines: [{ replaced: { sku: "CRO" } }, {}] };
    expect(substitutionDraftPayloadSchema.parse(draft)).toEqual(draft);
  });

  it("garde une saisie complète telle quelle", () => {
    const draft = {
      lines: [
        {
          replaced: { sku: "CRO", quantity: 2 },
          replacement: { sku: "PAI", quantity: 2, saleUnit: "piece" },
        },
      ],
      pricing: "as_ordered",
      reasonCode: "other",
      reason: "plus de croissants",
    };
    expect(substitutionDraftPayloadSchema.parse(draft)).toEqual(draft);
  });
});

describe("substitutionDraftPayloadSchema — strict sur la forme", () => {
  it.each([
    ["une quantité négative", { lines: [{ replaced: { quantity: -1 } }] }],
    ["une quantité nulle", { lines: [{ replacement: { quantity: 0 } }] }],
    ["une quantité décimale", { lines: [{ replacement: { quantity: 1.5 } }] }],
    ["un SKU vide", { lines: [{ replaced: { sku: "  " } }] }],
    ["un prix inconnu", { pricing: "legacy_ceiling" }],
    ["un motif inconnu", { reasonCode: "nope" }],
    ["une unité inconnue", { lines: [{ replacement: { saleUnit: "kg" } }] }],
    ["un champ inconnu", { lines: [], extra: true }],
  ])("refuse %s", (_case, draft) => {
    expect(substitutionDraftPayloadSchema.safeParse(draft).success).toBe(false);
  });

  it("refuse plus de lignes que la borne", () => {
    const lines = Array.from({ length: SUBSTITUTION_DRAFT_LINES_MAX + 1 }, () => ({}));
    expect(substitutionDraftPayloadSchema.safeParse({ lines }).success).toBe(false);
  });
});

describe("saveSubstitutionDraftPayloadSchema", () => {
  it("admet la révision 0 (aucun brouillon lu), refuse une révision négative", () => {
    expect(saveSubstitutionDraftPayloadSchema.safeParse({ revision: 0, payload: {} }).success).toBe(
      true,
    );
    expect(
      saveSubstitutionDraftPayloadSchema.safeParse({ revision: -1, payload: {} }).success,
    ).toBe(false);
  });
});

describe("proposeSubstitutionPayloadSchema — le brouillon d'où vient la saisie", () => {
  const BASE = {
    lines: [{ replaced: { sku: "CRO", quantity: 2 }, replacement: { sku: "PAI", quantity: 2 } }],
    pricing: "as_ordered",
    reasonCode: "substitution_not_declared",
    seen: {
      correction: { billableBeforeCents: 528, billableAfterCents: 317 },
      supplement: { totalHtCents: 200, totalCents: 211, unitPrices: [] },
      ceilingCents: 0,
      pricing: "as_ordered",
    },
  };

  it("reste facultatif", () => {
    const parsed = proposeSubstitutionPayloadSchema.safeParse(BASE);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.draft).toBeUndefined();
  });

  it("porte l'id et la révision, ensemble", () => {
    const withDraft = { ...BASE, draft: { id: "d_1", revision: 3 } };
    expect(proposeSubstitutionPayloadSchema.parse(withDraft).draft).toEqual({
      id: "d_1",
      revision: 3,
    });
    expect(
      proposeSubstitutionPayloadSchema.safeParse({ ...BASE, draft: { id: "d_1" } }).success,
    ).toBe(false);
  });
});
