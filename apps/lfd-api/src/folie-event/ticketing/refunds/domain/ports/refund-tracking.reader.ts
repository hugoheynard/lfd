/** Le suivi des remboursements d'une soirée annulée. */
export interface RefundTracking {
  readonly cancellation: {
    readonly id: string;
    readonly decidedBy: string;
    readonly decidedAt: Date;
    readonly announcedPurchases: number;
    readonly announcedCents: number;
  };
  /** Les commandes que l'annulation a déjà remboursées (une décision chacune). */
  readonly treatedPurchases: number;
  /** Ce que ces décisions ont demandé à `payment`. */
  readonly decidedCents: number;
  /** Ce que `payment` dit avoir rendu sur ces commandes (`order_refund`). */
  readonly refundedCents: number;
  /** Les commandes qui ont encore un billet à rendre, sans décision. */
  readonly remainingPurchases: number;
  /** La dernière décision écrite ; `null` : aucune encore. */
  readonly lastProgressAt: Date | null;
  /** Les commandes que l'exécuteur a mises de côté après trop d'échecs. */
  readonly setAside: readonly SetAsideRefund[];
}

/** Une commande mise de côté : son dernier refus, à lire avant de la relancer. */
export interface SetAsideRefund {
  readonly purchaseId: string;
  readonly buyerName: string;
  readonly failures: number;
  readonly lastError: string;
  readonly setAsideAt: Date;
}

/** **Le tableau de suivi** d'une annulation (`plan-e5.md`, § 6.4). `null` : la soirée n'a pas de décision. */
export abstract class RefundTrackingReader {
  abstract ofEvent(eventId: string, legalEntityId: string): Promise<RefundTracking | null>;
}
