import type { Invoice } from "../entities/invoice.js";
import { CreditNoteRequestRefusedError } from "../errors/credit-note-request-errors.js";
import { refundCreditNote, type RefundCreditNote } from "./refund-credit-note.js";

/**
 * **La ventilation d'un avoir de remboursement, ou son refus par code**
 * (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 3.2).
 * Pur, et appelé AVANT de prendre un numéro : un refus venu plus tard
 * avorterait la transaction de l'appelant, dont la boucle doit continuer.
 *
 * Une facture qui n'a pas été acquittée à l'émission (la facture du mois) ne
 * se crédite pas automatiquement ; un montant au-delà de ce qui reste à
 * créditer non plus. Les avoirs antérieurs sont ceux que l'appelant a relus
 * dans sa transaction, ceux qu'il vient d'émettre compris.
 *
 * @throws {CreditNoteRequestRefusedError} `credit_not_prepaid`, puis
 *         `credit_exceeds_remaining` — dans cet ordre.
 */
export function creditNoteVentilationOf(
  corrected: Invoice,
  priorCreditNotes: readonly Invoice[],
  amountCents: number,
): RefundCreditNote {
  if (!corrected.isPrepaid) {
    throw new CreditNoteRequestRefusedError("credit_not_prepaid", corrected.number);
  }
  const prior = priorCreditNotes.map((note) => note.toState().vat);
  const note = refundCreditNote(corrected.toState().vat, prior, amountCents);
  if (note === null) {
    throw new CreditNoteRequestRefusedError("credit_exceeds_remaining", corrected.number);
  }
  return note;
}
