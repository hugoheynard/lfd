import type { CollectableOrder } from "../../ports/collection-candidates.reader.js";
import {
  assembleCollection,
  type AssemblyInput,
  type CollectableInvoice,
  type InvoiceCollectionMeans,
} from "../collection-assembly.js";
import { ENTITY_ID, SEPTEMBER, mandate, order } from "./collection-fixtures.js";

/**
 * **Une facture carte (code 48) n'entre pas dans un lot.** Une facture carte
 * acquittée (E5a) se lisait « prélèvement » : relue `card`, elle n'est ni
 * prélevée, ni écartée, ni comptée « sans mandat » — même quand son payeur a
 * un mandat actif et que son bon est encore à prélever. Les dates ne sont
 * comparées qu'entre elles : aucune horloge n'est lue.
 */
const AT = new Date("2026-10-02T09:00:00.000Z");

function input(overrides: Partial<AssemblyInput>): AssemblyInput {
  return {
    legalEntityId: ENTITY_ID,
    at: AT,
    payerPeriodStartsAt: () => SEPTEMBER.startsAt,
    statementMeansOf: () => "sepa_debit",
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

function invoiceOf(bon: CollectableOrder, means: InvoiceCollectionMeans): CollectableInvoice {
  return {
    invoiceId: "inv_card",
    number: "FA-LFD-2026-000001",
    totalCents: 1_000,
    orderIds: [bon.orderId],
    collectableOrderIds: [bon.orderId],
    means,
  };
}

describe("assembleCollection — la facture carte acquittée (E5a)", () => {
  it("témoin : la même facture lue « prélèvement » serait prélevée", () => {
    const bon = order("c_port");
    const { debits } = assembleCollection(
      input({ orders: [bon], invoices: new Map([[bon.orderId, invoiceOf(bon, "sepa_debit")]]) }),
    );

    expect(debits.size).toBe(1);
  });

  it("lue `card`, elle n'est ni prélevée, ni écartée, ni « sans mandat »", () => {
    const bon = order("c_port");
    const result = assembleCollection(
      input({ orders: [bon], invoices: new Map([[bon.orderId, invoiceOf(bon, "card")]]) }),
    );

    expect(result.debits.size).toBe(0);
    expect(result.exclusions).toEqual([]);
    expect(result.unmandatedCompanies).toEqual([]);
  });

  it("sans mandat non plus, elle n'est pas comptée « sans mandat »", () => {
    const bon = order("c_port");
    const result = assembleCollection(
      input({
        orders: [bon],
        mandates: [],
        invoices: new Map([[bon.orderId, invoiceOf(bon, "card")]]),
      }),
    );

    expect(result.debits.size).toBe(0);
    expect(result.exclusions).toEqual([]);
    expect(result.unmandatedCompanies).toEqual([]);
  });

  it("un payeur maison : la carte n'est pas écartée « maison »", () => {
    const bon = order("c_port");
    const result = assembleCollection(
      input({
        orders: [bon],
        inHousePayers: new Set(["c_port"]),
        invoices: new Map([[bon.orderId, invoiceOf(bon, "card")]]),
      }),
    );

    expect(result.exclusions).toEqual([]);
  });
});
