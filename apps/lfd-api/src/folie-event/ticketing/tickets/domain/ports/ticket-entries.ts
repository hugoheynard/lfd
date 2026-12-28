import type { Ticket } from "../ticket.js";

/**
 * **Les billets qui passent la porte, en écriture** (`plan-e3.md`, § 7.2).
 * Appelé dans la transaction d'un lot de passages : les billets se
 * verrouillent dans l'ordre de leur identifiant, comme pour une annulation,
 * puis l'entrée que l'agrégat a décidée s'écrit.
 */
export abstract class TicketEntries {
  /**
   * Les billets de cette société parmi ces identifiants, verrouillés jusqu'à
   * la fin de la transaction, dans l'ordre de leur identifiant. Un
   * identifiant inconnu, ou d'une autre société, n'est simplement pas rendu.
   */
  abstract lockWithin(
    ticketIds: readonly string[],
    legalEntityId: string,
  ): Promise<readonly Ticket[]>;

  /**
   * Écrit l'entrée de billets que `markEntered` vient de faire passer `used`.
   *
   * 🔴 Une écriture CONDITIONNELLE (`WHERE state = 'valid'`), et c'est voulu :
   * les billets sont verrouillés par {@link lockWithin}, la condition redit en
   * base ce que l'agrégat a vérifié, et un billet annulé entre-temps ne
   * deviendrait jamais `used` par cette écriture.
   */
  abstract saveEntries(tickets: readonly Ticket[]): Promise<void>;
}
