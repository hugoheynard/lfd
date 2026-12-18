import type { CardSubject } from "../../../../../payment/channels/subjects/index.js";
import { Invoice } from "../../../domain/entities/invoice.js";
import { BANK_CARD, SEPA_CREDIT_TRANSFER } from "../../../domain/entities/invoice.types.js";
import { issueInput } from "../../../domain/entities/__tests__/invoice-fixtures.js";
import { InvoiceNotFoundError } from "../../../domain/errors/invoice-not-found.error.js";
import { InvoiceCardRetentionReading } from "../invoice-card-retention-reading.js";
import { cardWorld } from "./invoice-card-doubles.js";

/**
 * Ce qu'une facture réglée par carte garde de son paiement
 * (`plan-facture-payee-par-lien.md`, § 9.1 B3) : la lecture que le geste
 * « Rembourser le trop-perçu » compose. Les dates ne sont comparées qu'entre
 * elles.
 */
const NOW = new Date("2026-10-20T10:00:00.000Z");
const INVOICE = Invoice.issue(issueInput({ paymentMeans: { code: BANK_CARD }, prepayment: null }));
const TTC = INVOICE.totalTtcCents;
const SUBJECT: CardSubject = { type: "invoice", id: INVOICE.id };

describe("InvoiceCardRetentionReading", () => {
  it("réglée par carte, au-delà de son reste dû : elle garde son reste dû, et nomme le paiement", async () => {
    const w = cardWorld(NOW);
    w.pieces.inserted.push(INVOICE);
    await w.subject.onPaid(SUBJECT, "cp_1", TTC + 500, "first");

    expect(await new InvoiceCardRetentionReading(w.reading).of(INVOICE.id)).toEqual({
      invoiceId: INVOICE.id,
      number: INVOICE.number,
      cardPaymentId: "cp_1",
      keptCents: TTC,
    });
  });

  it("pas encore réglée : rien", async () => {
    const w = cardWorld(NOW);
    w.pieces.inserted.push(INVOICE);

    expect(await new InvoiceCardRetentionReading(w.reading).of(INVOICE.id)).toBeNull();
  });

  it("une facture d'un autre moyen : rien", async () => {
    const w = cardWorld(NOW);
    const transfer = Invoice.issue(
      issueInput({ id: "inv_transfer", paymentMeans: { code: SEPA_CREDIT_TRANSFER } }),
    );
    w.pieces.inserted.push(transfer);

    expect(await new InvoiceCardRetentionReading(w.reading).of(transfer.id)).toBeNull();
  });

  it("une pièce inconnue est refusée", async () => {
    await expect(
      new InvoiceCardRetentionReading(cardWorld(NOW).reading).of("inv_x"),
    ).rejects.toThrow(InvoiceNotFoundError);
  });
});
