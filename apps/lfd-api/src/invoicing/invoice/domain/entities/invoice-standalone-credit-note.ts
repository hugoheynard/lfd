import { assertDocumentBodyV3 } from "../../../documents/domain/entities/invoice-document-invariants.js";
import { InvalidCreditNoteError } from "../errors/invoice-errors.js";
import type { IssueStandaloneCreditNoteInput } from "./invoice-inputs.js";
import { assertTotals, assertWithinCorrected } from "./invoice-invariants.js";
import { assertCorrectable, assertDates } from "./invoice-shape.js";
import {
  CREDIT_NOTE,
  INVOICE_BODY_V3,
  invoiceHeadOf,
  type InvoiceStateV3,
} from "./invoice.types.js";

/** Un motif tient sur l'en-tête du PDF et dans une note BG-1. */
export const CREDIT_REASON_MAX_LENGTH = 300;

/**
 * **L'état de l'avoir (381) d'une facture sans bon** (`plan-facture-libre.md`,
 * § 2.6 bis) : la tête de la facture corrigée, un corps v3 — ses lignes,
 * ses motifs de document, sa ventilation — et le motif imprimé ; ni
 * échéance, ni moyen, ni livraison. Les gardes de `Invoice.creditNote`
 * tiennent : pièce corrigeable, dates, lignes et totaux, rien au-delà de ce
 * qui reste sur chaque taux. Aucun autre appelant que
 * `Invoice.standaloneCreditNote` ; sorti d'`invoice.ts` pour qu'il reste
 * sous 300 lignes.
 *
 * @throws {InvalidCreditNoteError} pièce non corrigeable, facture de bons, motif vide ou trop long.
 * @throws {CreditNoteExceedsInvoiceError} dépasse la facture sur un taux.
 * @throws {InvalidInvoiceError} ligne ou motif de document mal formé.
 */
export function standaloneCreditNoteState(input: IssueStandaloneCreditNoteInput): InvoiceStateV3 {
  const corrected = input.corrected.toState();
  const number = input.number.value;
  if (corrected.bodyVersion !== INVOICE_BODY_V3) {
    throw new InvalidCreditNoteError(corrected.number, "une facture de bons a son propre avoir");
  }
  const reason = input.reason.trim();
  if (reason === "" || reason.length > CREDIT_REASON_MAX_LENGTH) {
    throw new InvalidCreditNoteError(
      corrected.number,
      `le motif est obligatoire et tient en ${String(CREDIT_REASON_MAX_LENGTH)} caractères`,
    );
  }
  assertCorrectable(corrected, {
    number: input.number,
    issuedOn: input.issuedOn,
    priorCorrectedIds: input.priorCreditNotes.map((note) => note.toState().correctedInvoiceId),
    orders: [],
  });
  assertDates(input.number, input.issuedOn, null);
  assertDocumentBodyV3(input.lines, input.allowanceChargeReasons, input.vat);
  assertTotals(number, input.lines, input.vat);
  const prior = input.priorCreditNotes.map((note) => note.toState().vat);
  assertWithinCorrected(corrected, prior, input.vat);
  return {
    ...invoiceHeadOf(corrected),
    bodyVersion: INVOICE_BODY_V3,
    id: input.id,
    number,
    type: CREDIT_NOTE,
    correctedInvoiceId: corrected.id,
    correctedInvoiceNumber: corrected.number,
    issuedOn: input.issuedOn,
    dueOn: null,
    paymentMeans: null,
    nothingDue: false,
    prepayment: null,
    orders: [],
    lines: [...input.lines],
    allowanceChargeReasons: [...input.allowanceChargeReasons],
    creditReason: reason,
    vat: input.vat,
    documentKey: null,
    documentSha256: null,
  };
}
