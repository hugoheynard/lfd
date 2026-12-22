import type { InvoiceVatBreakdown } from "@lfd/money";

import type { Invoice, IssueInvoiceInput, IssueStandaloneInvoiceInput } from "./invoice.js";
import type { StandaloneCreditAmount } from "../services/standalone-credit-note.js";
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
  /**
   * **La part de la facture que l'avoir ventile**, déjà nette des avoirs qui
   * l'ont reprise — taux par taux, base et TVA. Absente : toute la facture,
   * moins tous ses avoirs. Une facture qui constate plusieurs paiements la
   * donne pour qu'un remboursement ne se ventile que sur ce qu'il rembourse ;
   * l'avoir reste aussi borné par ce que toute la facture porte encore.
   */
  readonly part?: InvoiceVatBreakdown;
}

/**
 * **Ce qu'une application demande pour l'avoir d'une facture SANS BON**
 * (`plan-facture-libre.md`, § 2.6 bis) : la facture, par son identifiant —
 * le bloc relit elle et ses avoirs dans la transaction —, un montant TTC ou
 * « tout ce qui reste », et le motif imprimé. La ventilation est au bloc
 * (`standaloneCreditNoteBodyOf`).
 */
export interface StandaloneCreditNoteRequest {
  /** L'identifiant de l'avoir, assigné par l'appelant. */
  readonly id: string;
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly correctedInvoiceId: string;
  readonly amount: StandaloneCreditAmount;
  readonly reason: string;
}
