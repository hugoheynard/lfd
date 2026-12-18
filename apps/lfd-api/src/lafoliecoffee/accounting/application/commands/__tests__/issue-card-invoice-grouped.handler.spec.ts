import { SELLER_FACTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import type { CardInvoiceCandidate } from "../../../domain/services/card-invoicing.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { frozenOrder } from "../../../domain/services/__tests__/collection-fixtures.js";
import { IssueCardInvoiceCommand } from "../issue-card-invoice.command.js";
import { cardWorld } from "./card-invoice-doubles.js";

/**
 * **Le verdict « regroupée »** de la facture carte
 * (`plan-facture-carte-regroupee.md`, § 3.3, § 8.1) — l'orchestration, ports
 * doublés. Le payeur est au mensuel par défaut : la période du solde du
 * 30 septembre se ferme le 1er octobre. Les instants sont le SUJET : ils ne
 * se comparent qu'entre eux et à l'horloge FIXE du monde.
 */

const RETRAIT = new Date("2026-09-30T12:00:00.000Z");
const PAID = new Date("2026-09-29T09:00:00.000Z");
const ENTITY = SELLER_FACTS.legalEntityId;
const CLOSURE = paris("2026-10-01");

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

function groupedSince(w: ReturnType<typeof cardWorld>, effectiveFrom: Date): void {
  w.cardInvoicing.rows.push({
    id: `seg_${effectiveFrom.toISOString()}`,
    legalEntityId: ENTITY,
    payerCompanyId: "c_port",
    effectiveFrom,
    grouping: "per_period",
    reason: "Une facture par mois",
    createdAt: effectiveFrom,
    createdByStaffId: "staff_compta",
    cancelledAt: null,
    cancelledByStaffId: null,
  });
}

const issue = (w: ReturnType<typeof cardWorld>) =>
  w.handler.execute(new IssueCardInvoiceCommand("o_1"));

describe("IssueCardInvoiceHandler — une commande d'un payeur regroupé", () => {
  it("attend la clôture de sa période : ni facture, ni issue, ni journal", async () => {
    const w = cardWorld(RETRAIT);
    groupedSince(w, paris("2026-09-01"));
    w.reader.orders.set("o_1", order());

    const outcome = await issue(w);

    expect(outcome).toMatchObject({ outcome: "grouped", number: null });
    expect(outcome.message).toMatch(/^Facture regroupée à la clôture du 01\/10/u);
    expect(w.invoices.inserted).toHaveLength(0);
    expect(w.outcomes.rows.size).toBe(0);
    expect(w.journal.facts).toHaveLength(0);
  });

  it("regroupée même si l'argent ne tombe pas encore juste : l'émission de la clôture le rejugera", async () => {
    const w = cardWorld(RETRAIT);
    groupedSince(w, paris("2026-09-01"));
    w.reader.orders.set("o_1", order({ adjustmentPending: true }));

    expect((await issue(w)).outcome).toBe("grouped");
  });

  it("la facture regroupée de sa période déjà tentée (vide) : sa facture SEULE, comme avant", async () => {
    const w = cardWorld(RETRAIT);
    groupedSince(w, paris("2026-09-01"));
    w.groupedOutcomes.rows.push({
      key: { legalEntityId: ENTITY, payerCompanyId: "c_port", periodClosesAt: CLOSURE },
      outcome: "empty",
      invoiceId: null,
      message: null,
    });
    w.reader.orders.set("o_1", order());

    expect((await issue(w)).outcome).toBe("issued");
    expect(w.invoices.inserted).toHaveLength(1);
  });

  it("un regroupement qui prend effet APRÈS le début de la période n'y vaut pas", async () => {
    const w = cardWorld(RETRAIT);
    groupedSince(w, paris("2026-09-15"));
    w.reader.orders.set("o_1", order());

    expect((await issue(w)).outcome).toBe("issued");
  });

  it("sans réglage : la facture par commande, inchangée", async () => {
    const w = cardWorld(RETRAIT);
    w.reader.orders.set("o_1", order());

    expect((await issue(w)).outcome).toBe("issued");
  });

  it("pas encore soldée : `awaiting_settlement`, le réglage n'y change rien", async () => {
    const w = cardWorld(RETRAIT);
    groupedSince(w, paris("2026-09-01"));
    w.reader.orders.set("o_1", order({ billableCents: null, settledOn: null }));

    expect((await issue(w)).outcome).toBe("awaiting_settlement");
  });
});
