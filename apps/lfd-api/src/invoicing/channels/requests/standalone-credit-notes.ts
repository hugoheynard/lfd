import type { Invoice } from "../../invoice/domain/entities/invoice.js";
import type { StandaloneCreditNoteRequest } from "../../invoice/domain/entities/invoice-request.js";

/**
 * **L'avoir d'une facture sans bon** (`plan-facture-libre.md`, § 2.6 bis) :
 * une demande à part de `Invoices.credit`, qui crédite un remboursement carte
 * sur une facture de bons et rend un signal. Celle-ci crédite la facture
 * libre, quel que soit son moyen, et refuse par codes.
 *
 * S'exécute **dans l'unité de travail de l'appelant**, qu'elle rejoint : un
 * échec de l'appelant annule l'avoir, numéro compris.
 */
export abstract class StandaloneCreditNotes {
  /**
   * Émet l'avoir (381) au corps v3 et pose `invoice.credit_note_issued`.
   *
   * @throws {StandaloneCreditNoteRefusedError} par code — avant le numéro, ou
   *         après lui quand un avoir concurrent a consommé le reste : la
   *         transaction est alors défaite.
   * @throws {InvalidCreditNoteError} motif vide ou trop long.
   */
  abstract credit(request: StandaloneCreditNoteRequest): Promise<Invoice>;
}
