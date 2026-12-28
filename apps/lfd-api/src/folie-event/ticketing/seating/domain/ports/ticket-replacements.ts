/** Un billet d'une séance reportée, et le billet VIVANT qui le remplace. */
export interface TicketReplacement {
  readonly before: string;
  readonly after: string;
  /** La séance du remplaçant. */
  readonly sessionId: string;
  /** La réservation, la même des deux côtés. */
  readonly bookingRef: string;
  /** `false` : le remplaçant a changé de personne depuis le report. */
  readonly samePerson: boolean;
}

/**
 * **Qui remplace qui**, de report en report. Un billet donné n'est pas un
 * remplaçant : c'est une autre personne.
 */
export abstract class TicketReplacements {
  /** Les billets de cette séance qui ont un remplaçant vivant. */
  abstract of(sessionId: string): Promise<readonly TicketReplacement[]>;

  /** Les billets que celui-ci a remplacés, avec leur séance ; vide : un billet d'origine. */
  abstract behind(
    ticketId: string,
  ): Promise<readonly { readonly ticketId: string; readonly sessionId: string }[]>;
}
