import { invoiceVatBreakdown } from "@lfd/money";

import type { SubjectRefundPosition } from "../../../../../payment/channels/requests/card-settlement.reader.js";
import type { CardSubject } from "../../../../../payment/channels/subjects/index.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { Invoice } from "../../../domain/entities/invoice.js";
import { BANK_CARD } from "../../../domain/entities/invoice.types.js";
import { ISSUED_ON, issueInput } from "../../../domain/entities/__tests__/invoice-fixtures.js";
import { InvoiceNotPayableByCardError } from "../../../domain/errors/invoice-card-settlement-errors.js";
import { InvoiceNotFoundError } from "../../../domain/errors/invoice-not-found.error.js";
import { cardWorld } from "./invoice-card-doubles.js";

/**
 * **La facture, sujet du bloc `payment`** (plan
 * `plan-facture-payee-par-lien.md`, § 9.1 B3–B4) : un paiement n'est jamais
 * refusé, l'encaissé est rangé tel quel, un écart sonne, le verrou de la
 * facture précède toute écriture. Les dates ne sont comparées qu'entre elles.
 */

const NOW = new Date("2026-10-20T10:00:00.000Z");
const INVOICE = Invoice.issue(issueInput({ paymentMeans: { code: BANK_CARD }, prepayment: null }));
const TTC = INVOICE.totalTtcCents;
const SUBJECT: CardSubject = { type: "invoice", id: INVOICE.id };

type Line = ReturnType<Invoice["toState"]>["lines"][number];

function creditNote(lines: readonly Line[]): Invoice {
  return Invoice.creditNote({
    id: "cn_1",
    number: InvoiceNumber.compose("LFD", 2026, 2),
    issuedOn: ISSUED_ON,
    corrected: INVOICE,
    priorCreditNotes: [],
    orders: [],
    lines,
    vat: invoiceVatBreakdown({
      goods: lines.map((line) => ({ htCents: line.amountCents, vatRate: line.vatRate })),
      allowances: [],
      charges: [],
    }),
  });
}

/** Un avoir de 1,00 € HT sur la première ligne. */
function partialCredit(): Invoice {
  const first = INVOICE.toState().lines[0];
  return creditNote(first === undefined ? [] : [{ ...first, amountCents: 100 }]);
}

function world(...pieces: Invoice[]) {
  const w = cardWorld(NOW);
  w.pieces.inserted.push(INVOICE, ...pieces);
  return w;
}

function position(refunded: number): SubjectRefundPosition {
  return {
    subject: SUBJECT,
    chargedCents: TTC,
    refundedCents: refunded,
    refundedByNature: { return: refunded, adjustment: 0, unattributed: 0 },
    inFlightByForm: { remainder: 0, amount: 0, unattributed: 0 },
  };
}

describe("InvoiceSubjectSettlement.onPaid", () => {
  it("appliqué : verrouille la facture, range l'encaissé, publie le fait, sans cloche", async () => {
    const w = world();

    expect(await w.subject.onPaid(SUBJECT, "cp_1", TTC, "first")).toBe("applied");

    expect(w.log).toEqual([`lock:${INVOICE.id}`, `save:${INVOICE.id}`]);
    expect(w.settlements.rows.get(INVOICE.id)).toEqual({
      invoiceId: INVOICE.id,
      cardPaymentId: "cp_1",
      amountCents: TTC,
      refundedCents: 0,
      settledAt: NOW,
    });
    expect(w.durable.facts).toEqual([
      {
        type: "invoice.settled_by_card",
        key: `invoice.settled_by_card:${INVOICE.id}`,
        payload: { invoiceId: INVOICE.id, cardPaymentId: "cp_1", amountCents: TTC },
      },
    ]);
    expect(w.notifier.notices).toEqual([]);
  });

  it("déjà appliqué : le même paiement rejoué n'écrit rien de plus", async () => {
    const w = world();
    await w.subject.onPaid(SUBJECT, "cp_1", TTC, "first");

    expect(await w.subject.onPaid(SUBJECT, "cp_1", TTC, "first")).toBe("already_applied");

    expect(w.log.filter((entry) => entry.startsWith("save:"))).toHaveLength(1);
    expect(w.durable.facts).toHaveLength(1);
  });

  it("trop-perçu : un avoir posé avant le paiement — l'encaissé est rangé, la cloche nomme facture et montant", async () => {
    const note = partialCredit();
    const w = world(note);

    expect(await w.subject.onPaid(SUBJECT, "cp_1", TTC, "first")).toBe("applied");

    expect(w.settlements.rows.get(INVOICE.id)?.amountCents).toBe(TTC);
    expect(w.notifier.notices).toHaveLength(1);
    expect(w.notifier.notices[0]).toMatchObject({
      kind: "invoice.card_overpaid",
      link: `/finance/factures/${INVOICE.id}`,
      idempotencyKey: `notification:invoice.card_overpaid:${INVOICE.id}:cp_1`,
    });
    expect(w.notifier.notices[0]?.body).toContain(INVOICE.number);
    expect(w.notifier.notices[0]?.body).toMatch(/1,\d\d\s€/u);
  });

  it("paiement partiel : rangé, la cloche sonne, la facture reste à payer du reste", async () => {
    const w = world();

    expect(await w.subject.onPaid(SUBJECT, "cp_1", TTC - 300, "first")).toBe("applied");

    expect(w.notifier.notices.map((notice) => notice.kind)).toEqual(["invoice.card_underpaid"]);
    expect(await w.linkable.quote(SUBJECT)).toMatchObject({ payable: true, amountCents: 300 });
  });

  it("un second paiement sur une facture réglée n'a pas de ligne : il sonne, tout entier trop-perçu", async () => {
    const w = world();
    await w.subject.onPaid(SUBJECT, "cp_1", TTC, "first");

    expect(await w.subject.onPaid(SUBJECT, "cp_2", TTC, "complement")).toBe("applied");

    expect(w.settlements.rows.get(INVOICE.id)?.cardPaymentId).toBe("cp_1");
    expect(w.notifier.notices.map((notice) => notice.idempotencyKey)).toEqual([
      `notification:invoice.card_overpaid:${INVOICE.id}:cp_2`,
    ]);
    expect(w.durable.facts).toHaveLength(1);
  });
});

describe("InvoiceSubjectSettlement — le verrou, l'annulation, la description", () => {
  it("lockSubject prend le verrou de la facture, et refuse une facture inconnue", async () => {
    const w = world();

    await w.subject.lockSubject(SUBJECT);
    await expect(w.subject.lockSubject({ type: "invoice", id: "absente" })).rejects.toBeInstanceOf(
      InvoiceNotFoundError,
    );
    expect(w.log).toEqual([`lock:${INVOICE.id}`, "lock:absente"]);
  });

  it("annulée si et seulement si ses avoirs ont tout crédité", async () => {
    expect(await world().subject.isCancelled(SUBJECT)).toBe(false);
    expect(await world(partialCredit()).subject.isCancelled(SUBJECT)).toBe(false);
    expect(await world(creditNote(INVOICE.toState().lines)).subject.isCancelled(SUBJECT)).toBe(
      true,
    );
  });

  it("se décrit par son numéro et son payeur, mène à sa fiche, et se pointe chez le prestataire", async () => {
    const state = INVOICE.toState();

    expect(await world().subject.describe(SUBJECT)).toEqual({
      label: `Facture ${state.number} — ${state.buyer.name}`,
      link: `/finance/factures/${INVOICE.id}`,
      metadata: { invoice_number: state.number, app: "lafoliecoffee" },
    });
  });

  it("aucune intention d'avant le bloc à rapprocher", async () => {
    const w = world();

    expect(await w.subject.claim()).toBeNull();
    expect(await w.subject.referencesSince()).toEqual([]);
  });
});

describe("InvoiceSubjectSettlement.onRefundOutcome", () => {
  it("un remboursement réussi s'inscrit et sonne ; la facture reste réglée", async () => {
    const w = world();
    await w.subject.onPaid(SUBJECT, "cp_1", TTC, "first");

    await w.subject.onRefundOutcome(SUBJECT, {
      kind: "succeeded",
      refundId: "rf_1",
      providerRef: "re_1",
      amountCents: 500,
      currency: "eur",
      requestId: null,
      position: position(500),
    });

    expect(w.settlements.rows.get(INVOICE.id)?.refundedCents).toBe(500);
    expect(w.notifier.notices.map((notice) => notice.kind)).toEqual(["invoice.card_refund"]);
    expect(w.notifier.notices[0]?.body).toContain("avoir");
    expect(await w.linkable.quote(SUBJECT)).toEqual({ payable: false, reason: "settled" });
  });

  it("un constat non terminal s'inscrit sans sonner", async () => {
    const w = world();
    await w.subject.onPaid(SUBJECT, "cp_1", TTC, "first");

    await w.subject.onRefundOutcome(SUBJECT, {
      kind: "recorded",
      refundId: "rf_1",
      providerRef: "re_1",
      amountCents: 500,
      currency: "eur",
      status: "pending",
      requestId: null,
      position: position(0),
    });

    expect(w.notifier.notices).toEqual([]);
  });
});

describe("InvoiceLinkableSubject.quote", () => {
  it("payable du reste dû, au nom du vendeur et de l'acheteur figés", async () => {
    const state = INVOICE.toState();

    expect(await world().linkable.quote(SUBJECT)).toEqual({
      payable: true,
      amountCents: TTC,
      payeeName: state.seller.name,
      payerName: state.buyer.name,
      reference: state.number,
      dueOn: state.dueOn,
    });
  });

  it("un avoir partiel posé après l'envoi baisse le montant de la page", async () => {
    const note = partialCredit();

    expect(await world(note).linkable.quote(SUBJECT)).toMatchObject({
      amountCents: TTC - note.totalTtcCents,
    });
  });

  it("réglée par carte : plus payable ; créditée en totalité : annulée", async () => {
    const paid = world();
    await paid.subject.onPaid(SUBJECT, "cp_1", TTC, "first");

    expect(await paid.linkable.quote(SUBJECT)).toEqual({ payable: false, reason: "settled" });
    expect(await world(creditNote(INVOICE.toState().lines)).linkable.quote(SUBJECT)).toEqual({
      payable: false,
      reason: "cancelled",
    });
  });

  it("refuse une facture d'un autre moyen, et une facture inconnue", async () => {
    const debit = Invoice.issue(
      issueInput({
        id: "inv_debit",
        number: InvoiceNumber.compose("LFD", 2026, 3),
        paymentMeans: { code: "59", mandateReference: "RUM-1" },
      }),
    );
    const w = world(debit);

    await expect(w.linkable.quote({ type: "invoice", id: "inv_debit" })).rejects.toBeInstanceOf(
      InvoiceNotPayableByCardError,
    );
    await expect(w.linkable.quote({ type: "invoice", id: "absente" })).rejects.toBeInstanceOf(
      InvoiceNotFoundError,
    );
  });
});
