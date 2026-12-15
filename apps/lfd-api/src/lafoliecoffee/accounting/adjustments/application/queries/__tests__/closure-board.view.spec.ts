import { paris } from "../../../../domain/services/__tests__/billing-mode-fixtures.js";
import { frozenOrder } from "../../../../domain/services/__tests__/collection-fixtures.js";
import { simulateInvoiceDossier } from "../../../../domain/services/invoice-dossier.js";
import type { InvoiceableOrder } from "../../../../domain/services/monthly-invoicing.js";
import type { BoardGroup } from "../../../domain/services/closure-board-group.js";
import { groupViewOf } from "../closure-board.view.js";

/** Les jours ne se comparent qu'entre eux, jamais à l'horloge. */
const PLACED = new Date("2026-03-02T08:00:00.000Z");

function order(orderNumber: string): InvoiceableOrder {
  return {
    orderId: `id_${orderNumber}`,
    orderNumber,
    companyId: "c_port",
    placedAt: PLACED,
    receivedOn: "2026-03-20",
    billedCompanyId: null,
    frozen: frozenOrder(orderNumber, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
  };
}

function group(overrides: Partial<BoardGroup>): BoardGroup {
  return {
    payerId: "c_port",
    payerName: "Boulangerie du Port SARL",
    collectionMeans: "sepa_debit",
    mandateReference: null,
    budgetCommitmentNumber: null,
    period: { startsAt: paris("2026-03-01"), closesAt: paris("2026-04-01") },
    orders: [],
    toPointCount: 0,
    verdict: "will_leave",
    orderBlockers: [],
    payerBlockers: [],
    periodQuote: false,
    retainedUntil: null,
    resumedOn: null,
    retainedMessage: null,
    ...overrides,
  };
}

describe("groupViewOf — le montant d'une facture à venir", () => {
  const [kept, left] = [order("ORD-1"), order("ORD-2")];
  const orders = [
    { order: kept, settledOn: "2026-03-20", gaps: [], billable: true },
    { order: left, settledOn: "2026-03-20", gaps: ["inconsistent" as const], billable: false },
  ];

  it("est celui que l'émission donnerait, sur ses seuls bons facturables", () => {
    const { vat } = simulateInvoiceDossier([kept.frozen]).invoice;
    expect(groupViewOf(group({ orders })).totalTtcCents).toBe(vat.totalCents);
  });

  it("n'existe plus quand ses bons sont partis sur une autre facture", () => {
    const view = groupViewOf(group({ orders, verdict: "resumed", resumedOn: "2026-04-03" }));
    expect(view.totalTtcCents).toBeNull();
  });
});
