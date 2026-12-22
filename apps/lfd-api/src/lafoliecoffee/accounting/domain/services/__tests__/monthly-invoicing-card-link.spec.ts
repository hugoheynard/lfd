import {
  invoicePaymentMeansOf,
  ordersByPayer,
  planMonthlyInvoices,
  type InvoiceableOrder,
  type MandateContext,
} from "../monthly-invoicing.js";
import { ENTITY_ID, frozenOrder, mandate } from "./collection-fixtures.js";

/**
 * La carte par lien fige le 48 SANS mandat ni déjà payé
 * (`plan-facture-payee-par-lien.md`, § 5.2) : la facture que son lien règle.
 * Les dates ne sont comparées qu'entre elles.
 */
const PLACED = new Date("2026-09-15T08:00:00.000Z");

function bon(companyId: string): InvoiceableOrder {
  return {
    orderId: `o_${companyId}`,
    orderNumber: `ORD-${companyId}`,
    companyId,
    placedAt: PLACED,
    receivedOn: "2026-09-16",
    billedCompanyId: null,
    frozen: frozenOrder(`ORD-${companyId}`, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
  };
}

function planned(overrides: Partial<MandateContext>) {
  const { invoices } = planMonthlyInvoices(
    ordersByPayer([bon("c_port")], []),
    {
      legalEntityId: ENTITY_ID,
      follows: [],
      mandates: [],
      collectionForms: new Map(),
      collectionMeansOf: () => "sepa_debit",
      ...overrides,
    },
    new Set(),
  );
  return invoices.map((invoice) => ({
    means: invoice.means,
    mandate: invoice.mandate,
    paymentMeans: invoicePaymentMeansOf(invoice),
  }));
}

describe("invoicePaymentMeansOf — la carte par lien", () => {
  it("rend le 48 sans référence de mandat", () => {
    expect(invoicePaymentMeansOf({ means: "card_link", mandate: null })).toEqual({ code: "48" });
  });

  it("ignore un mandat qu'on lui passerait : la carte n'en a pas", () => {
    expect(invoicePaymentMeansOf({ means: "card_link", mandate: mandate("c_port") })).toEqual({
      code: "48",
    });
  });
});

describe("le plan d'une période à la carte par lien", () => {
  it("une période à la carte : une facture 48, sans mandat effectif, même avec un mandat actif", () => {
    expect(
      planned({ collectionMeansOf: () => "card_link", mandates: [mandate("c_port")] }),
    ).toEqual([{ means: "card_link", mandate: null, paymentMeans: { code: "48" } }]);
  });

  it("un payeur sans mandat passé depuis à la carte : sa facture part à la carte", () => {
    expect(planned({ currentMeansOf: () => "card_link" })).toEqual([
      { means: "card_link", mandate: null, paymentMeans: { code: "48" } },
    ]);
  });

  it("avec un mandat actif, une période prélevée le reste malgré la carte programmée", () => {
    expect(
      planned({ currentMeansOf: () => "card_link", mandates: [mandate("c_port")] })[0]
        ?.paymentMeans,
    ).toEqual({ code: "59", mandateReference: "RUM-c-port" });
  });
});
