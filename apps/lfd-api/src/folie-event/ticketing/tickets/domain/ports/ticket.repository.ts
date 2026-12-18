import type { Ticket } from "../ticket.js";

/**
 * **Les billets, en écriture**. Appelé dans la transaction de l'appelant : une
 * inscription émet ses billets après avoir pris ses places ; rendre un billet
 * écrit l'annulation avant de rendre la place.
 */
export abstract class TicketRepository {
  abstract issue(tickets: readonly Ticket[]): Promise<void>;

  abstract load(ticketId: string): Promise<Ticket | null>;

  /**
   * Écrit l'annulation d'un billet que la méthode métier vient d'annuler.
   *
   * 🔴 Une écriture CONDITIONNELLE, et c'est voulu (`plan-e2.md`, § 5.1) :
   * `UPDATE … WHERE state = 'valid' RETURNING`. Le porteur, l'équipe et
   * l'annulation de la soirée peuvent se croiser ; seule la ligne réellement
   * passée de `valid` à `cancelled` rend sa place. Un `load → save` y perdrait
   * cette garantie pour zéro invariant de plus.
   *
   * @returns `true` si cet appel a annulé le billet ; `false` si un autre
   *   geste l'avait déjà fait — alors la place ne se rend pas.
   */
  abstract saveCancellation(ticket: Ticket): Promise<boolean>;
}
