import {
  effectiveMandateOf,
  judgeMandate,
  leavesInvoiceAlone,
  type JudgedMeans,
  type VerdictContext,
} from "../collection-verdict.js";
import { ENTITY_ID, mandate } from "./collection-fixtures.js";

/**
 * Une facture à la carte (code 48) n'est jamais prélevée : son bon reçoit un
 * verdict `card` à part — ni débit, ni « sans mandat » —, et la forme
 * `bank_transfer` servie aujourd'hui ne bouge pas. Les dates ne sont
 * comparées qu'entre elles.
 */
const PLACED = new Date("2026-09-15T08:00:00.000Z");
const AT = new Date("2026-09-30T22:00:00.000Z");
const ORDER = { companyId: "a", placedAt: PLACED, billedCompanyId: "a" };

function context(means: JudgedMeans, withMandate: boolean): VerdictContext {
  return {
    legalEntityId: ENTITY_ID,
    at: AT,
    follows: [],
    mandates: withMandate ? [mandate("a")] : [],
    collectionForms: new Map(),
    consumedMandates: new Set(),
    liveSchemes: [],
    collectionMeansOf: () => means,
  };
}

describe("judgeMandate — la carte", () => {
  it("un bon d'une facture carte : `card`, même avec un mandat actif", () => {
    expect(judgeMandate(ORDER, context("card", true))).toEqual({ kind: "card", payerId: "a" });
  });

  it("un bon d'une facture carte sans mandat n'est pas « sans mandat »", () => {
    expect(judgeMandate(ORDER, context("card", false))).toEqual({ kind: "card", payerId: "a" });
  });

  it("le virement garde sa forme", () => {
    expect(judgeMandate(ORDER, context("bank_transfer", true))).toEqual({
      kind: "bank_transfer",
      payerId: "a",
    });
  });

  it("le prélèvement reste jugé sur le mandat", () => {
    expect(judgeMandate(ORDER, context("sepa_debit", true)).kind).toBe("debit");
    expect(judgeMandate(ORDER, context("sepa_debit", false))).toMatchObject({
      kind: "exclude",
      reason: "no_mandate",
    });
  });
});

describe("effectiveMandateOf — la carte n'a pas de mandat", () => {
  it("rend `null` sous la carte, le mandat sous le prélèvement", () => {
    expect(effectiveMandateOf(ORDER, context("card", true))).toBeNull();
    expect(effectiveMandateOf(ORDER, context("sepa_debit", true))?.companyId).toBe("a");
  });
});

describe("leavesInvoiceAlone", () => {
  it("la carte, le virement et l'ailleurs laissent la facture ; le débit et l'écart non", () => {
    expect(leavesInvoiceAlone({ kind: "card", payerId: "a" })).toBe(true);
    expect(leavesInvoiceAlone({ kind: "bank_transfer", payerId: "a" })).toBe(true);
    expect(leavesInvoiceAlone({ kind: "elsewhere" })).toBe(true);
    expect(leavesInvoiceAlone({ kind: "exclude", reason: "no_mandate", payerId: "a" })).toBe(false);
  });
});
