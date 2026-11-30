import {
  proposeSubstitutionPayloadSchema,
  isSingleStoredSubstitution,
  substitutionInputSchema,
  substitutionLinesOf,
  substitutionStoredPayloadSchema,
  substitutionStoredSeenSchema,
} from "../accounting-substitution.js";
import { checkJournalFact } from "../journal-facts/index.js";

/**
 * Le prix d'un remplacement (`plan-prix-du-remplacement.md`, § 2.6) : la
 * saisie l'exige, la relecture d'une proposition rangée avant lui le lit
 * `legacy_ceiling`, et le fait du complément le porte sans l'exiger.
 */

/** Une ligne, et la forme rangée avant les lignes : le remplacé et le remplaçant à la racine. */
const LINE = {
  replaced: { sku: "CRO", quantity: 2 },
  replacement: { sku: "PAI", quantity: 2, saleUnit: "piece" },
};
const SINGLE = LINE;
const ARTICLES = { lines: [LINE] };

const SEEN = {
  correction: { billableBeforeCents: 528, billableAfterCents: 317 },
  supplement: {
    totalHtCents: 200,
    totalCents: 211,
    unitPrices: [{ sku: "PAI", unitPriceMillicents: 200_000 }],
  },
  ceilingCents: 200,
};

describe("la saisie d'un remplacement", () => {
  it("🔴 exige le prix, sans défaut", () => {
    expect(substitutionInputSchema.safeParse(ARTICLES).success).toBe(false);
    expect(substitutionInputSchema.parse({ ...ARTICLES, pricing: "replacement" }).pricing).toBe(
      "replacement",
    );
  });

  it("refuse le plafond d'hier à la saisie, et un `seen` sans prix", () => {
    expect(
      substitutionInputSchema.safeParse({ ...ARTICLES, pricing: "legacy_ceiling" }).success,
    ).toBe(false);
    const proposal = { ...ARTICLES, pricing: "as_ordered", reasonCode: "other", reason: "x" };
    expect(proposeSubstitutionPayloadSchema.safeParse({ ...proposal, seen: SEEN }).success).toBe(
      false,
    );
    expect(
      proposeSubstitutionPayloadSchema.safeParse({
        ...proposal,
        seen: { ...SEEN, pricing: "as_ordered" },
      }).success,
    ).toBe(true);
  });
});

describe("la saisie à plusieurs lignes", () => {
  it("admet deux lignes, refuse une liste vide et la forme à une ligne", () => {
    const second = {
      replaced: { sku: "RAI", quantity: 4 },
      replacement: { sku: "CHO", quantity: 4 },
    };
    const parsed = substitutionInputSchema.parse({ lines: [LINE, second], pricing: "as_ordered" });
    expect(parsed.lines[1]?.replacement.saleUnit).toBe("piece");
    expect(substitutionInputSchema.safeParse({ lines: [], pricing: "as_ordered" }).success).toBe(
      false,
    );
    expect(substitutionInputSchema.safeParse({ ...SINGLE, pricing: "as_ordered" }).success).toBe(
      false,
    );
  });
});

describe("la relecture d'une proposition rangée", () => {
  it("🔴 la forme à une ligne se relit telle quelle, et se lit en une ligne", () => {
    const stored = substitutionStoredPayloadSchema.parse({ ...SINGLE, pricing: "as_ordered" });
    expect(isSingleStoredSubstitution(stored)).toBe(true);
    expect(substitutionLinesOf(stored)).toEqual([LINE]);
    const lines = substitutionStoredPayloadSchema.parse({ ...ARTICLES, pricing: "as_ordered" });
    expect(isSingleStoredSubstitution(lines)).toBe(false);
    expect(substitutionLinesOf(lines)).toEqual([LINE]);
  });

  it("🔴 une proposition d'avant le choix se lit au plafond d'hier", () => {
    expect(substitutionStoredPayloadSchema.parse(SINGLE).pricing).toBe("legacy_ceiling");
    expect(substitutionStoredPayloadSchema.parse(ARTICLES).pricing).toBe("legacy_ceiling");
    expect(substitutionStoredSeenSchema.parse(SEEN).pricing).toBe("legacy_ceiling");
  });

  it("garde le prix choisi, et refuse un plafond négatif", () => {
    expect(
      substitutionStoredPayloadSchema.parse({ ...ARTICLES, pricing: "as_ordered" }).pricing,
    ).toBe("as_ordered");
    expect(substitutionStoredSeenSchema.safeParse({ ...SEEN, ceilingCents: -1 }).success).toBe(
      false,
    );
  });
});

describe("le fait `order.supplement_recorded`", () => {
  const fact = {
    subjectLabel: "ORD-160",
    origin: { id: "ord_1", name: "ORD-142" },
    proposalId: "prop_1",
    kind: "substitution",
    receivedOn: "2030-01-10",
    pricedAsOf: "2030-01-08T08:00:00.000Z",
    lines: [{ sku: "PAI", quantity: 2 }],
    totalHtCents: 200,
    totalCents: 211,
    reasonCode: "substitution_not_declared",
    reason: "Article remplacé non saisi",
    replaced: { sku: "CRO", quantity: 2, saleUnit: "piece" },
    correctionId: "cor_1",
    ceilingCents: 200,
  };

  it("accepte un fait écrit avant le prix, et un fait qui le porte", () => {
    expect(checkJournalFact("order.supplement_recorded", fact)).toBeNull();
    expect(
      checkJournalFact("order.supplement_recorded", { ...fact, pricing: "as_ordered" }),
    ).toBeNull();
    expect(
      checkJournalFact("order.supplement_recorded", { ...fact, pricing: "gratuit" }),
    ).not.toBeNull();
  });
});
