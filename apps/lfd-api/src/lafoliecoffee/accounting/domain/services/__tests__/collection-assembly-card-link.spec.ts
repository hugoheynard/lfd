import type { CollectableOrder } from "../../ports/collection-candidates.reader.js";
import {
  assembleCollection,
  type AssemblyInput,
  type CollectableInvoice,
} from "../collection-assembly.js";
import { ENTITY_ID, SEPTEMBER, mandate, order } from "./collection-fixtures.js";

/**
 * **Rien d'un payeur à la carte par lien n'entre dans le lot**
 * (`plan-facture-payee-par-lien.md`, § 5) : sa facture 48 n'est ni prélevée
 * ni « sans mandat », ses bons pas encore facturés non plus. Les dates ne
 * sont comparées qu'entre elles.
 */
const AT = new Date("2026-10-02T09:00:00.000Z");

function input(overrides: Partial<AssemblyInput>): AssemblyInput {
  return {
    legalEntityId: ENTITY_ID,
    at: AT,
    payerPeriodStartsAt: () => SEPTEMBER.startsAt,
    statementMeansOf: () => "card_link",
    orders: [],
    follows: [],
    mandates: [mandate("c_port")],
    collectionForms: new Map(),
    consumedMandates: new Set(),
    inHousePayers: new Set(),
    companyNames: new Map([["c_port", "Boulangerie du Port"]]),
    liveSchemes: [],
    invoices: new Map(),
    manualInvoices: [],
    invoicingFloor: SEPTEMBER.startsAt,
    ...overrides,
  };
}

function cardInvoice(orders: readonly CollectableOrder[]): CollectableInvoice {
  return {
    invoiceId: "inv_card",
    number: "FA-LFD-2026-000001",
    totalCents: 1_000 * orders.length,
    orderIds: orders.map((o) => o.orderId),
    collectableOrderIds: orders.map((o) => o.orderId),
    means: "card",
  };
}

describe("assembleCollection — un payeur à la carte par lien", () => {
  it("sa facture 48 n'est ni prélevée, ni écartée, même avec un mandat actif", () => {
    const bon = order("c_port");
    const invoice = cardInvoice([bon]);

    const result = assembleCollection(
      input({ orders: [bon], invoices: new Map([[bon.orderId, invoice]]) }),
    );

    expect(result.debits.size).toBe(0);
    expect(result.exclusions).toEqual([]);
    expect(result.unmandatedCompanies).toEqual([]);
  });

  it("un bon sans facture, d'une période à la carte, n'est ni prélevé ni « sans mandat »", () => {
    const bon = order("c_port");

    const result = assembleCollection(input({ orders: [bon], invoicingFloor: null }));

    expect(result.debits.size).toBe(0);
    expect(result.exclusions).toEqual([]);
    expect(result.unmandatedCompanies).toEqual([]);
  });

  it("un bon sans mandat d'un payeur passé depuis à la carte quitte le prélèvement", () => {
    const bon = order("c_port");

    const result = assembleCollection(
      input({
        orders: [bon],
        mandates: [],
        manualInvoices: [],
        invoicingFloor: null,
        statementMeansOf: () => "sepa_debit",
        currentMeansOf: () => "card_link",
      }),
    );

    expect(result.debits.size).toBe(0);
    expect(result.exclusions).toEqual([]);
    expect(result.unmandatedCompanies).toEqual([]);
  });
});
