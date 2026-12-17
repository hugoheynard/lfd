/** La suite unique des numéros, remise à un chaque année. */
export abstract class EventNumbers {
  /**
   * Réserve `count` rangs d'un coup et rend le premier. À appeler dans la
   * transaction qui crée les événements.
   */
  abstract reserve(year: number, count: number): Promise<number>;
}
