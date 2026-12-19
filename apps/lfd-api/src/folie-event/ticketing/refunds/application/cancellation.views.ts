/** **L'aperçu d'une annulation payante** (`plan-e5.md`, § 6.4) : ce que « Valider » rendra. */
export interface FolieEventCancellationPreviewView {
  /** Les commandes payées qui ont un billet à rendre : à renvoyer tel quel à la validation. */
  readonly purchases: number;
  /** Le montant à rendre, en centimes : à renvoyer tel quel à la validation. */
  readonly amountCents: number;
  readonly tickets: number;
  /** Les billets payés déjà entrés : ils restent, et ne se rendent pas (question 4). */
  readonly usedTickets: number;
  /** Les billets gratuits et offerts encore valides : annulés, sans argent. */
  readonly freeTickets: number;
  /** Les commandes payées sans place : elles restent dans « À rembourser ». */
  readonly unfulfilledPurchases: number;
}

/** La décision d'annulation payante, telle que la personne l'a validée. */
export interface FolieEventCancellationDecisionView {
  readonly id: string;
  readonly decidedBy: string;
  readonly decidedAt: string;
  readonly announcedPurchases: number;
  readonly announcedCents: number;
}

/**
 * **Le suivi des remboursements** d'une soirée annulée (`plan-e5.md`, § 6.4).
 * Sans décision d'annulation payante, `cancellation` est `null` et tout vaut zéro.
 */
export interface FolieEventRefundTrackingView {
  readonly cancellation: FolieEventCancellationDecisionView | null;
  /** Les commandes déjà remboursées par l'exécuteur : « 300 sur 1 000 traitées ». */
  readonly treatedPurchases: number;
  /** Les commandes qui attendent encore leur remboursement. */
  readonly remainingPurchases: number;
  /** Ce que les décisions ont demandé à `payment`, en centimes. */
  readonly decidedCents: number;
  /** Ce que `payment` dit avoir rendu sur ces commandes, en centimes. */
  readonly refundedCents: number;
  /** La dernière commande traitée ; `null` : aucune encore. */
  readonly lastProgressAt: string | null;
  /**
   * Les commandes que l'exécuteur ne reprend plus après cinq échecs : leur
   * dernier refus, à corriger avant de les relancer.
   */
  readonly setAside: readonly FolieEventSetAsideRefundView[];
}

/** Une commande mise de côté par l'exécuteur. */
export interface FolieEventSetAsideRefundView {
  readonly purchaseId: string;
  readonly failures: number;
  readonly lastError: string;
  readonly setAsideAt: string;
}
