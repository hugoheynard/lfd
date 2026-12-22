import type { InvoiceVatBreakdown } from "@lfd/money";

import type { Invoice } from "../entities/invoice.js";
import { CreditNoteRequestRefusedError } from "../errors/credit-note-request-errors.js";
import { refundCreditNote, remainingByRate, type RefundCreditNote } from "./refund-credit-note.js";

/**
 * **La ventilation d'un avoir de remboursement, ou son refus par code**
 * (`documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 2.1).
 * Pur, et appelé AVANT de prendre un numéro : un refus venu plus tard
 * avorterait la transaction de l'appelant, dont la boucle doit continuer.
 *
 * Une facture qui n'a pas été acquittée à l'émission (la facture du mois) ne
 * se crédite pas automatiquement ; un montant au-delà de ce qui reste à
 * créditer non plus. Les avoirs antérieurs sont ceux que l'appelant a relus
 * dans sa transaction, ceux qu'il vient d'émettre compris.
 *
 * Avec une `part` (déjà nette de ses avoirs), le montant se ventile sur elle
 * seule — et le dernier avoir qui la solde en prend le reste exact —, puis
 * doit encore tenir, taux par taux, dans ce que toute la facture porte.
 *
 * @throws {CreditNoteRequestRefusedError} `credit_not_prepaid`, puis
 *         `credit_exceeds_remaining` — dans cet ordre.
 */
export function creditNoteVentilationOf(
  corrected: Invoice,
  priorCreditNotes: readonly Invoice[],
  amountCents: number,
  part?: InvoiceVatBreakdown,
): RefundCreditNote {
  if (!corrected.isPrepaid) {
    throw new CreditNoteRequestRefusedError("credit_not_prepaid", corrected.number);
  }
  const prior = priorCreditNotes.map((note) => note.toState().vat);
  const invoiced = corrected.toState().vat;
  const note =
    part === undefined
      ? refundCreditNote(invoiced, prior, amountCents)
      : refundCreditNote(part, [], amountCents);
  if (note === null || !fitsInvoice(note.vat, invoiced, prior)) {
    throw new CreditNoteRequestRefusedError("credit_exceeds_remaining", corrected.number);
  }
  return note;
}

/** L'avoir tient-il, taux par taux, dans ce que la facture porte encore ? */
function fitsInvoice(
  credit: InvoiceVatBreakdown,
  invoiced: InvoiceVatBreakdown,
  prior: readonly InvoiceVatBreakdown[],
): boolean {
  const left = remainingByRate(invoiced, prior);
  return credit.categories.every((category) => {
    const rate = left.find((candidate) => candidate.rate === category.rate);
    return (
      rate !== undefined &&
      category.taxableBaseCents <= rate.baseCents &&
      category.vatCents <= rate.vatCents
    );
  });
}
