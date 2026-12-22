import { judgeMandate, effectiveMandateOf, type VerdictContext } from "../collection-verdict.js";
import { ENTITY_ID, mandate } from "./collection-fixtures.js";

/**
 * Un payeur à la carte par lien n'est jamais prélevé : ses bons reçoivent le
 * verdict `card` — ni débit, ni « sans mandat » —, même avec un mandat actif.
 * Les dates ne sont comparées qu'entre elles.
 */
const PLACED = new Date("2026-09-15T08:00:00.000Z");
const AT = new Date("2026-09-30T22:00:00.000Z");
const ORDER = { companyId: "a", placedAt: PLACED, billedCompanyId: "a" };

function context(withMandate: boolean): VerdictContext {
  return {
    legalEntityId: ENTITY_ID,
    at: AT,
    follows: [],
    mandates: withMandate ? [mandate("a")] : [],
    collectionForms: new Map(),
    consumedMandates: new Set(),
    liveSchemes: [],
    collectionMeansOf: () => "card_link",
  };
}

describe("judgeMandate — la carte par lien", () => {
  it("un bon d'un payeur à la carte : `card`, même avec un mandat actif", () => {
    expect(judgeMandate(ORDER, context(true))).toEqual({ kind: "card", payerId: "a" });
  });

  it("sans mandat, il n'est pas « sans mandat »", () => {
    expect(judgeMandate(ORDER, context(false))).toEqual({ kind: "card", payerId: "a" });
  });

  it("aucun mandat effectif : la facture n'en imprime pas", () => {
    expect(effectiveMandateOf(ORDER, context(true))).toBeNull();
  });
});
