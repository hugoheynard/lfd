/** Un tarif de la soirée, en vente ou retiré. */
export interface SeatingTicketType {
  readonly id: string;
  /** Le nom français, que l'équipe reconnaît. */
  readonly name: string;
  readonly onSale: boolean;
}

/** Une séance, telle que le plan de table en a besoin. */
export interface SeatingSession {
  readonly title: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** `null` : l'événement n'a pas de lieu. */
  readonly venueId: string | null;
  /** Tous les tarifs de l'événement, retirés compris : leurs billets restent valables. */
  readonly ticketTypes: readonly SeatingTicketType[];
}

/**
 * **La séance vue du plan de table** (`plan-de-table.md`, § 9) : déclarée et
 * tenue par le programme, lue par la billetterie. Sans verrou.
 */
export abstract class SeatingSessions {
  /**
   * `null` : la séance n'existe pas, a été enlevée de son événement, ou son
   * événement n'est d'aucune de ces sociétés — le mur est dans la requête.
   */
  abstract of(sessionId: string, legalEntityIds: readonly string[]): Promise<SeatingSession | null>;

  /**
   * Quand finit chaque séance, SANS mur : l'effacement des données de santé
   * passe pour toutes les sociétés. Enlevée de son événement, elle y est encore
   * — ses billets disent s'il reste quelqu'un ; une inconnue est absente.
   */
  abstract endsOf(sessionIds: readonly string[]): Promise<ReadonlyMap<string, Date>>;

  /**
   * Quand commence la séance, SANS mur : un client que son jeton a désigné. Enlevée
   * de son événement, elle y est encore ; `null` : inconnue.
   */
  abstract startOf(sessionId: string): Promise<Date | null>;
}
