/** L'annulation d'un complément ramené, telle qu'elle s'écrit. */
export interface MovedGestureOrderRecord {
  readonly orderId: string;
  readonly keptOrderId: string;
  readonly cancelledBy: string;
  readonly reason: string;
  readonly cancelledAt: Date;
}

/** Le complément annulé : ses deux numéros et ce qu'il facturait, en centimes. */
export interface CancelledGestureOrder {
  readonly orderNumber: string;
  readonly keptOrderNumber: string;
  readonly totalHtCents: number;
  readonly totalCents: number;
}

/**
 * Port d'**écriture** du complément ramené sur le bon de son origine.
 *
 * Écriture nue, conditionnée en base, comme l'annulation
 * (`OrderCancellationRepository`) : la règle tient entière dans le `where` — un
 * complément `gesture`, remis, dont l'origine EST la commande gardée.
 */
export abstract class MovedGestureOrderRepository {
  /** `null` : rien n'a franchi, et rien n'est écrit. */
  abstract cancelMovedToNote(
    record: MovedGestureOrderRecord,
  ): Promise<CancelledGestureOrder | null>;
}
