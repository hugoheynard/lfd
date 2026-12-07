/** L'arrêt vivant d'une commande, et la tournée où aller le verrouiller. */
export interface LocatedOrderStop {
  readonly stopId: string;
  readonly roundId: string;
}

/**
 * **L'arrêt vivant d'une commande**, pour le constat de la comptabilité
 * (`ObservedOrderRoundDesk`) : le commerce ne connaît que la commande. Un port
 * à part de `DeliveryRoundRepository` (ISP) : il ne charge rien, il dit où
 * aller verrouiller.
 */
export abstract class OrderStopLocator {
  /** L'arrêt ni retiré ni clos de la commande (I3 : un au plus), ou `null`. */
  abstract liveStopOf(orderId: string): Promise<LocatedOrderStop | null>;
}
