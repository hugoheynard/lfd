import type { Invoice, IssueInvoiceInput, IssueStandaloneInvoiceInput } from "./invoice.js";
import type { InvoiceOrderReference } from "./invoice.types.js";

/**
 * **Ce qu'une application demande pour une facture** (`le-bloc-invoicing.md`,
 * § 3.1) : tout ce que la pièce fige, sauf son numéro et son vendeur — le
 * vendeur est composé par l'émission depuis `legalEntityId`, le numéro pris
 * dans la séquence de l'entité. Les gardes de bons ont été jugées avant.
 */
export type InvoiceRequest = Omit<IssueInvoiceInput, "number" | "sellerFacts" | "seller"> & {
  readonly legalEntityId: string;
};

/**
 * **Ce qu'une application demande pour une facture SANS BON**
 * (`plan-facture-libre.md`, § 2.12) : la même demande, sans pièce citée, au
 * corps v3 — groupes titrés, remises de ligne en montant, motifs des remises
 * et frais de document. Réservée à la facture libre.
 */
export type StandaloneInvoiceRequest = Omit<
  IssueStandaloneInvoiceInput,
  "number" | "sellerFacts" | "seller"
> & {
  readonly legalEntityId: string;
};

/**
 * **Ce qu'une application demande pour un avoir de remboursement** (§ 3.2) :
 * la facture corrigée et ses avoirs déjà émis (relus dans la transaction de
 * l'appelant, ceux qu'il vient d'émettre compris), les pièces citées à
 * recopier, et le montant TTC à créditer. La ventilation est à l'émission.
 */
export interface CreditNoteRequest {
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly corrected: Invoice;
  readonly priorCreditNotes: readonly Invoice[];
  readonly orders: readonly InvoiceOrderReference[];
  readonly amountCents: number;
}
