/** Les billets d'une origine, comptés une fois par vente : un réémis prend la place de son billet d'avant. */
export interface TicketTally {
  /** Les places émises à l'origine, sans les réémis d'un report ; une place revendue en reste une. */
  readonly issued: number;
  /** Ceux qui tiennent encore : valides ou entrés. */
  readonly standing: number;
  /** Ceux qui sont entrés à la porte. */
  readonly used: number;
  /** Ceux qui sont annulés, sauf par un report, un don ou une revente (un autre billet les remplace). */
  readonly cancelled: number;
  /** La valeur de ceux qui tiennent : le prix payé, la valeur de l'offre, rien pour un gratuit. */
  readonly valueCents: number;
}

/** La recette d'un taux de TVA, lue sur les billets et les lignes de remboursement. */
export interface RateFigures {
  /** Le taux imprimé ; `null` : des billets sans taux. */
  readonly vatRatePercent: number | null;
  /** Le prix payé des billets vendus à ce taux, réémis exclus. */
  readonly collectedCents: number;
  /** Ce que les décisions de remboursement rendent à ce taux. */
  readonly refundDecidedCents: number;
}

/** L'argent de l'événement, commande par commande. */
export interface MoneyFigures {
  /** Les commandes payées, quel que soit leur état depuis. */
  readonly paidPurchases: number;
  readonly collectedCents: number;
  /** L'encaissé des commandes payées sans billet (`paid_unfulfilled`) : il n'a pas de taux. */
  readonly unticketedCents: number;
  /** Ce que les décisions de remboursement rendent, toutes commandes. */
  readonly refundDecidedCents: number;
  /** Ce que `payment` dit rendu (`order_refund`). */
  readonly refundedCents: number;
  /** Décidé et pas encore rendu, commande par commande : de l'argent encore dû. */
  readonly toRefundCents: number;
  /** Les commandes dites remboursées à la main : le montant rendu n'est écrit nulle part. */
  readonly refundedByHandPurchases: number;
  readonly refundedByHandCollectedCents: number;
}

/** Les compteurs de la porte, toutes séances de l'événement. */
export interface PresenceFigures {
  readonly ticketEntries: number;
  readonly walkIns: number;
  readonly exits: number;
}

/** Les billets revendus d'un client à un autre (`plan-e6.md`, § 6.6). */
export interface ResaleFigures {
  readonly count: number;
  /** Ce que les acheteurs ont payé, déjà compté dans la recette. */
  readonly soldCents: number;
  /** Ce qui est dû aux vendeurs, remboursé ou non. */
  readonly dueCents: number;
}

/** Ce que les tables de la billetterie savent d'un événement, compté en base. */
export interface EventReportFigures {
  readonly sold: TicketTally;
  readonly offered: TicketTally;
  readonly free: TicketTally;
  /** Les billets réémis par un report. */
  readonly reissued: number;
  /** Les billets rendus par une décision de remboursement. */
  readonly refundedTickets: number;
  readonly resales: ResaleFigures;
  readonly presence: PresenceFigures;
  /** Un taux par ligne, sans taux en dernier. */
  readonly rates: readonly RateFigures[];
  readonly money: MoneyFigures;
}

/**
 * **Le bilan d'un événement** (`plan-e5.md`, § 6.5), lu dans `folie_event`
 * seul, la société dans chaque `where`.
 */
export abstract class EventReportReader {
  abstract of(eventId: string, legalEntityId: string): Promise<EventReportFigures>;
}
