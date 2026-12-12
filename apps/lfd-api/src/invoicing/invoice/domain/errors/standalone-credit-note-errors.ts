import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Pourquoi l'avoir d'une facture sans bon ne s'émet pas
 * (`documentation/comptabilite/facturation/plan-facture-libre.md`, § 2.6 bis) :
 * des CODES, levés avant toute écriture, que l'application traduit en refus
 * nommés dans ses mots. Des valeurs écrites dans aucun journal.
 *
 * - `credit_invoice_not_found` : la pièce n'existe pas ;
 * - `credit_not_standalone` : la pièce n'est pas une facture sans bon (un
 *   avoir, ou une facture de bons, qui a son propre chemin) ;
 * - `credit_nothing_due` : une facture rien à payer n'a rien à créditer ;
 * - `credit_amount_not_positive` : un montant nul, négatif ou non entier ;
 * - `credit_exceeds_remaining` : au-delà de ce qui reste à créditer.
 */
export type StandaloneCreditNoteRefusalCode =
  | "credit_invoice_not_found"
  | "credit_not_standalone"
  | "credit_nothing_due"
  | "credit_amount_not_positive"
  | "credit_exceeds_remaining";

/**
 * Un avoir de facture sans bon refusé. L'application
 * le traduit ; le message le dit pour le cas où il serait lu ailleurs.
 */
export class StandaloneCreditNoteRefusedError extends BusinessError {
  constructor(
    readonly refusal: StandaloneCreditNoteRefusalCode,
    readonly invoiceRef: string,
    /** Ce qui reste à créditer, en centimes TTC, quand le refus le dit. */
    readonly remainingCents: number | null = null,
  ) {
    super(
      `invoicing.standalone_credit_note.${refusal}`,
      `L'avoir sur la pièce ${invoiceRef} est refusé (${refusal}) : vérifier la facture et ses avoirs déjà émis.`,
    );
  }
}
