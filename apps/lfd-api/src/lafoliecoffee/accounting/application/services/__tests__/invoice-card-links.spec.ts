import {
  Invoice,
  issueInput,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { BANK_CARD, SEPA_CREDIT_TRANSFER } from "../../../../../invoicing/channels/body/index.js";
import {
  FixedCardSettlements,
  RecordingInvoicePayLinks,
  invoiceCardLinks,
} from "./invoice-pay-link-doubles.js";

/**
 * Les lectures carte d'une page (`plan-facture-payee-par-lien.md`, § 5.3) :
 * réglée ou pas, et l'adresse du lien vivant tant qu'il reste à payer. Les
 * dates ne sont comparées qu'entre elles.
 */
const SETTLED_AT = new Date("2026-10-20T09:30:00.000Z");

function cardToPay(id: string): Invoice {
  return Invoice.issue(issueInput({ id, paymentMeans: { code: BANK_CARD }, prepayment: null }));
}

async function openLink(links: RecordingInvoicePayLinks, invoiceId: string): Promise<string> {
  const { url } = await links.open(
    { type: "invoice", id: invoiceId },
    { origin: "lafoliecoffee", payerLabel: "Le Bistrot", by: "system", byLabel: null },
  );
  return url;
}

describe("InvoiceCardLinks", () => {
  it("une facture à payer, non réglée : sans jour de règlement, avec l'adresse de son lien", async () => {
    const links = new RecordingInvoicePayLinks();
    const url = await openLink(links, "inv_card");

    const read = await invoiceCardLinks(undefined, links).of([cardToPay("inv_card")]);

    expect(read.get("inv_card")).toEqual({ settledOn: null, payUrl: url });
  });

  it("réglée par son lien : le jour (Paris) du règlement, et plus d'adresse à suivre", async () => {
    const links = new RecordingInvoicePayLinks();
    await openLink(links, "inv_card");
    const settlements = new FixedCardSettlements();
    settlements.settled.set("inv_card", {
      invoiceId: "inv_card",
      cardPaymentId: "cp_1",
      amountCents: 1_000,
      refundedCents: 0,
      settledAt: SETTLED_AT,
    });

    const read = await invoiceCardLinks(settlements, links).of([cardToPay("inv_card")]);

    expect(read.get("inv_card")).toEqual({ settledOn: "2026-10-20", payUrl: null });
  });

  it("une facture d'un autre moyen n'y est pas, et rien n'est lu pour elle", async () => {
    const transfer = Invoice.issue(
      issueInput({ id: "inv_transfer", paymentMeans: { code: SEPA_CREDIT_TRANSFER } }),
    );

    const read = await invoiceCardLinks().of([transfer]);

    expect(read.size).toBe(0);
  });

  it("à payer sans lien vivant : pas d'adresse inventée", async () => {
    const read = await invoiceCardLinks().of([cardToPay("inv_card")]);

    expect(read.get("inv_card")).toEqual({ settledOn: null, payUrl: null });
  });
});
