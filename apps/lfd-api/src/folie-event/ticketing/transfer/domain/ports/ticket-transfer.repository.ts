import type { TicketTransfer } from "../ticket-transfer.js";

/** **Les cessions, en écriture** (`plan-e6.md`, § 5), dans la transaction de l'appelant. */
export abstract class TicketTransferRepository {
  /**
   * @returns `false` : une autre offre court déjà pour ce billet
   *   (`ticket_transfer_one_offered_per_ticket`) ; rien n'est écrit.
   */
  abstract add(transfer: TicketTransfer): Promise<boolean>;

  /** L'offre, VERROUILLÉE (`FOR UPDATE`) jusqu'à la fin de la transaction. */
  abstract loadForUpdate(transferId: string): Promise<TicketTransfer | null>;

  /** L'offre vivante de ce billet, verrouillée ; `null` : aucune. */
  abstract offeredForUpdate(ticketId: string): Promise<TicketTransfer | null>;

  /** Combien de fois ce billet a été proposé, offres reprises comprises. */
  abstract countOf(ticketId: string): Promise<number>;

  abstract save(transfer: TicketTransfer): Promise<void>;

  /**
   * Oublie les destinataires des offres jamais acceptées dont la séance,
   * à l'heure copiée sur le billet, a commencé avant `startedBefore`. Une écriture nue, sans invariant : rien d'autre ne lit
   * ces deux colonnes, et rejouée elle ne trouve plus rien.
   *
   * @returns combien d'offres ont été oubliées.
   */
  abstract forgetRecipients(startedBefore: Date, at: Date): Promise<number>;
}
