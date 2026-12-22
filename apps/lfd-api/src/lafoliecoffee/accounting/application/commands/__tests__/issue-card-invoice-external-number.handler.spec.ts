import { renderFacturXml } from "../../../../../invoicing/channels/documents/index.js";
import type { CardInvoiceCandidate } from "../../../domain/services/card-invoicing.js";
import { frozenOrder } from "../../../domain/services/__tests__/collection-fixtures.js";
import { IssueCardInvoiceCommand } from "../issue-card-invoice.command.js";
import { cardWorld } from "./card-invoice-doubles.js";

/**
 * **La facture carte et la référence de commande du client** (plan
 * `reference-de-commande-du-client.md`, § 5 et § 6) : lue sous le verrou
 * de la commande avec le reste du candidat, figée sur la pièce avec le HT du
 * bon, et portée par BT-13 — une facture carte n'a qu'un bon. Les instants ne
 * sont comparés qu'à l'horloge FIXE du monde.
 */

const RETRAIT = new Date("2026-09-30T12:00:00.000Z");
const PAID = new Date("2026-09-29T09:00:00.000Z");

function order(overrides: Partial<CardInvoiceCandidate> = {}): CardInvoiceCandidate {
  return {
    orderId: "o_1",
    orderNumber: "ORD-001",
    companyId: "c_port",
    billedCompanyId: null,
    placedAt: PAID,
    clientele: "pro",
    cancelled: false,
    paymentStatus: "paid",
    totalCents: 1_000,
    billableCents: 1_000,
    paidAt: PAID,
    handedOverAt: RETRAIT,
    receivedOn: "2026-09-30",
    settledOn: "2026-09-30",
    invoiced: false,
    chargedCents: 1_000,
    refundedCents: 0,
    adjustmentRefundedCents: 0,
    adjustmentPending: false,
    adjustmentStopped: false,
    follows: [],
    frozen: frozenOrder("ORD-001", PAID),
    deliveryNoteNumbers: ["BL-001-1"],
    ...overrides,
  };
}

async function issued(candidate: CardInvoiceCandidate) {
  const w = cardWorld(RETRAIT);
  w.reader.orders.set("o_1", candidate);
  const outcome = await w.handler.execute(new IssueCardInvoiceCommand("o_1"));
  return { outcome, invoice: w.invoices.inserted[0] };
}

describe("IssueCardInvoiceHandler — la référence de commande du client", () => {
  it("la fige sur le bon avec son HT, égal à la base de la pièce, et BT-13 la porte", async () => {
    const { outcome, invoice } = await issued(order({ externalOrderNumber: "PO-CARTE-12" }));

    expect(outcome.outcome).toBe("issued");
    const state = invoice?.toState();
    expect(state?.orders[0]?.externalOrderNumber).toBe("PO-CARTE-12");
    expect(state?.orders[0]?.pretaxCents).toBe(state?.vat.taxableBaseCents);
    expect(invoice === undefined ? "" : renderFacturXml(invoice)).toContain(
      "<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>PO-CARTE-12</ram:IssuerAssignedID>",
    );
  });

  it("sans référence : le bon n'en porte pas, BT-13 reste vide, le HT est figé quand même", async () => {
    const { invoice } = await issued(order());

    const state = invoice?.toState();
    expect(state?.orders[0]).not.toHaveProperty("externalOrderNumber");
    expect(state?.orders[0]?.pretaxCents).toBe(state?.vat.taxableBaseCents);
    expect(invoice === undefined ? "" : renderFacturXml(invoice)).not.toContain(
      "BuyerOrderReferencedDocument",
    );
  });
});
