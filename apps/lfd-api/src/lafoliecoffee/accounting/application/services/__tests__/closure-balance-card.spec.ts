import { placeOf, type BalancedInvoice } from "../closure-balance.js";

/**
 * Une facture carte (code 48) dans le bilan d'une clôture : ni prélèvement,
 * ni virement attendu — elle se regarde. Aucune ne s'y trouve aujourd'hui :
 * une carte acquittée n'est pas une facture de clôture. Les jours ne se
 * comparent qu'entre eux.
 */
const TODAY = "2026-04-20";

function cardInvoice(overrides: Partial<BalancedInvoice> = {}): BalancedInvoice {
  return {
    invoiceId: "inv_1",
    payerCompanyId: "c_1",
    name: "Chalet Arolle",
    totalCents: 10_000,
    dueOn: "2026-04-30",
    means: "card",
    facts: undefined,
    orderStates: ["due"],
    ...overrides,
  };
}

describe("placeOf — la carte", () => {
  it("se range « à regarder », jamais au prélèvement", () => {
    expect(placeOf(cardInvoice(), null, TODAY)).toEqual({ name: "to_check", reason: null });
  });

  it("même quand le fichier du jour la dirait prélevable", () => {
    const verdicts = {
      collectable: new Set(["inv_1"]),
      excluded: new Map(),
      currentMeansOf: () => "sepa_debit" as const,
    };
    expect(placeOf(cardInvoice(), verdicts, TODAY).name).toBe("to_check");
  });
});
