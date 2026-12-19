/** Des places qui passent d'une séance à la séance qui la remplace. */
export interface SeatMove {
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly fromSessionId: string;
  readonly toSessionId: string;
  readonly count: number;
  /** La jauge de la nouvelle séance : jamais au-delà. */
  readonly capacity: number;
}

/**
 * **Déplacer des places d'une séance à l'autre** au report (`plan-e5.md`,
 * § 6.3, point 3) : elles quittent `taken` de l'ancienne et entrent dans
 * celui de la nouvelle. Les compteurs des tarifs ne bougent pas — mêmes
 * tarifs, rien n'est vendu ni rendu (`sold` et `high_water` intacts). Dans la
 * transaction de l'appelant.
 */
export abstract class SessionSeatMoves {
  /** @throws {SessionFullError} la nouvelle séance n'a pas la place. */
  abstract move(seats: SeatMove): Promise<void>;
}
