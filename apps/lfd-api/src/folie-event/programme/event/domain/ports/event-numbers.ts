/** La suite des numéros : une seule pour toutes les sociétés, remise à un chaque année. */
export abstract class EventNumbers {
  /**
   * Réserve le rang suivant. À appeler dans la transaction qui crée
   * l'événement : annulée, elle rend le rang.
   */
  abstract next(year: number): Promise<number>;
}
