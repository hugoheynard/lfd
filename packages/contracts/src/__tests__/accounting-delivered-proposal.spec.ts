import { proposeDeliveredCorrectionPayloadSchema } from "../accounting-delivered-correction.js";
import {
  proposeDeliveredSupplementPayloadSchema,
  SUPPLEMENT_DRAFT_LINES_MAX,
  supplementLinesSchema,
} from "../accounting-delivered-supplement.js";

/**
 * Les routes de proposition de « Corriger le livré » et de « Des articles en
 * plus » : le brouillon d'où vient la saisie, facultatif ; la borne des
 * lignes du complément, sur la route seulement.
 */

const CORRECTION = {
  departing: [{ sku: "CRO", quantity: 3 }],
  reasonCode: "shortfall_not_declared",
  seen: { billableBeforeCents: 528, billableAfterCents: 317 },
};

const SUPPLEMENT = {
  lines: [{ sku: "CRO", quantity: 2 }],
  reasonCode: "surplus_not_declared",
  seen: { totalHtCents: 200, totalCents: 211, unitPrices: [] },
};

/** `count` articles distincts, une pièce chacun. */
function linesOf(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    sku: `SKU-${String(index)}`,
    quantity: 1,
  }));
}

describe.each([
  ["proposeDeliveredCorrectionPayloadSchema", proposeDeliveredCorrectionPayloadSchema, CORRECTION],
  ["proposeDeliveredSupplementPayloadSchema", proposeDeliveredSupplementPayloadSchema, SUPPLEMENT],
] as const)("%s — le brouillon d'où vient la saisie", (_name, schema, body) => {
  it("reste facultatif : une proposition sans brouillon, comme avant lui", () => {
    const parsed = schema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.draft).toBeUndefined();
  });

  it("porte l'id et la révision, ensemble", () => {
    expect(schema.parse({ ...body, draft: { id: "d_1", revision: 3 } }).draft).toEqual({
      id: "d_1",
      revision: 3,
    });
    expect(schema.safeParse({ ...body, draft: { id: "d_1" } }).success).toBe(false);
    expect(schema.safeParse({ ...body, draft: { id: " ", revision: 1 } }).success).toBe(false);
    expect(schema.safeParse({ ...body, draft: { id: "d_1", revision: 0 } }).success).toBe(false);
  });
});

describe("la borne des lignes du complément", () => {
  it("🔴 la route admet SUPPLEMENT_DRAFT_LINES_MAX lignes, pas une de plus", () => {
    const at = { ...SUPPLEMENT, lines: linesOf(SUPPLEMENT_DRAFT_LINES_MAX) };
    const beyond = { ...SUPPLEMENT, lines: linesOf(SUPPLEMENT_DRAFT_LINES_MAX + 1) };

    expect(proposeDeliveredSupplementPayloadSchema.safeParse(at).success).toBe(true);
    expect(proposeDeliveredSupplementPayloadSchema.safeParse(beyond).success).toBe(false);
  });

  it("🔴 le schéma des lignes ne la porte pas : une proposition rangée au-delà se relit", () => {
    expect(supplementLinesSchema.safeParse(linesOf(SUPPLEMENT_DRAFT_LINES_MAX + 1)).success).toBe(
      true,
    );
  });

  it("la borne n'efface pas la règle d'un article dit une fois", () => {
    const twice = { ...SUPPLEMENT, lines: [...SUPPLEMENT.lines, ...SUPPLEMENT.lines] };
    expect(proposeDeliveredSupplementPayloadSchema.safeParse(twice).success).toBe(false);
  });
});
