/** Les places prises, par séance et par tarif ; un identifiant absent n'en a aucune. */
export interface SeatsTaken {
  readonly bySession: ReadonlyMap<string, number>;
  readonly byTicketType: ReadonlyMap<string, number>;
  /**
   * Par tarif, le rang que l'échelle de prix a atteint : le plus haut nombre de
   * places payées, qu'un remboursement ne fait pas redescendre. Le même que la
   * garde lit pour facturer — pas `byTicketType`, qui compte aussi les places
   * gardées et offertes.
   */
  readonly rankByTicketType: ReadonlyMap<string, number>;
}

/**
 * **Combien de places sont prises**, par séance et par tarif, pour une liste
 * d'événements (`plan-e2.md`, § 5). Déclarée et tenue par la billetterie, lue
 * par le programme pour refuser de retirer un événement, d'enlever un tarif ou
 * de baisser une capacité sous ce qui est pris, et pour dire ce qui reste.
 *
 * Lue sur le compteur de la jauge, qui fait foi pour prendre. Appelée dans une
 * transaction, elle voit les places que cette transaction vient de prendre.
 */
export abstract class TakenSeats {
  /** Seulement les lignes des sociétés données : le mur est dans la requête. */
  abstract of(eventIds: readonly string[], legalEntityIds: readonly string[]): Promise<SeatsTaken>;
}
