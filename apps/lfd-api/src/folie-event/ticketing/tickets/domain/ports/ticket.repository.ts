import type { Ticket, TicketSnapshot } from "../ticket.js";

/** Les deux numéros lus avant un geste sur la personne d'un billet. */
export type SeenRevisions = Pick<TicketSnapshot, "attendeeRev" | "guestLinkRev">;

/**
 * **Les billets, en écriture**. Appelé dans la transaction de l'appelant : une
 * inscription émet ses billets après avoir pris ses places ; rendre un billet
 * écrit l'annulation avant de rendre la place.
 */
export abstract class TicketRepository {
  abstract issue(tickets: readonly Ticket[]): Promise<void>;

  abstract load(ticketId: string): Promise<Ticket | null>;

  /** Le billet, s'il est d'une de ces sociétés : le mur est dans la requête. */
  abstract loadWithin(ticketId: string, legalEntityIds: readonly string[]): Promise<Ticket | null>;

  /**
   * Les billets valides ET entrés d'une séance, de sa société seulement, dans
   * l'ordre de leur identifiant : ceux qui tiennent une place (le report).
   */
  abstract standingOfSession(sessionId: string, legalEntityId: string): Promise<readonly Ticket[]>;

  /** Les billets encore valides d'un événement, de sa société seulement. */
  abstract validOfEvent(eventId: string, legalEntityId: string): Promise<readonly Ticket[]>;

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

  /**
   * Écrit l'attribution, ou le lien refait, que la méthode métier vient de poser. Conditionnelle,
   * comme {@link saveCancellation} : une annulation ou une entrée croisée passe
   * avant ou après, jamais sous l'attribution. Deux attributions croisées ne
   * partagent jamais un numéro de personne : la seconde hériterait de ce qu'on
   * savait de la première. Un lien refait non plus : il s'ouvrirait pour une autre.
   *
   * @param seen les numéros lus avant le geste.
   * @returns `false` si le billet n'est plus valide en base, ou si l'un des deux
   *   numéros a avancé depuis : rien n'est écrit.
   */
  abstract saveAttendee(ticket: Ticket, seen: SeenRevisions): Promise<boolean>;

  /**
   * {@link saveCancellation} pour plusieurs billets, en une écriture par motif
   * et par instant : la même condition, `state = 'valid'`, ligne à ligne.
   *
   * @returns les identifiants que cet appel a réellement annulés ; eux seuls
   *   rendent leur place.
   */
  abstract saveCancellations(tickets: readonly Ticket[]): Promise<ReadonlySet<string>>;
}
