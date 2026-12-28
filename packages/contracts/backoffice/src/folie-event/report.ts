/** Le bilan d'un événement, tel que `GET …/events/:id/report` le rend : des comptes et des centimes. */

/** Les billets d'une origine, comptés une fois par vente : un réémis prend la place de son billet d'avant. */
export interface FolieEventReportTally {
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
export interface FolieEventReportRateFigures {
  /** Le taux imprimé ; `null` : des billets sans taux. */
  readonly vatRatePercent: number | null;
  /** Le prix payé des billets vendus à ce taux, réémis exclus. */
  readonly collectedCents: number;
  /** Ce que les décisions de remboursement rendent à ce taux. */
  readonly refundDecidedCents: number;
}

/** Les billets revendus d'un client à un autre (`plan-e6.md`, § 6.6). */
export interface FolieEventReportResales {
  readonly count: number;
  /** Ce que les acheteurs ont payé, déjà compté dans la recette. */
  readonly soldCents: number;
  /** Ce qui est dû aux vendeurs, remboursé ou non. */
  readonly dueCents: number;
}

/** Les compteurs de la porte, toutes séances de l'événement. */
export interface FolieEventReportPresenceFigures {
  readonly ticketEntries: number;
  readonly walkIns: number;
  readonly exits: number;
}

/** Une ligne de recette : ce qu'un taux a encaissé, ce qu'on en rend, ce qui reste. */
export interface FolieEventReportRateRevenue extends FolieEventReportRateFigures {
  /** Encaissé moins le remboursement décidé, parti ou non. */
  readonly netCents: number;
}

/** L'argent de l'événement, net de ce que `payment` a réellement rendu. */
export interface FolieEventReportRevenue {
  readonly byRate: readonly FolieEventReportRateRevenue[];
  readonly paidPurchases: number;
  readonly collectedCents: number;
  readonly unticketedCents: number;
  readonly refundDecidedCents: number;
  readonly refundedCents: number;
  /** Décidé et pas encore rendu : le bilan le montre « à rendre ». */
  readonly toRefundCents: number;
  /** Encaissé moins rendu par `payment` ; les remboursements à la main n'y sont pas déduits. */
  readonly netCents: number;
  readonly refundedByHand: { readonly purchases: number; readonly collectedCents: number };
}

export interface FolieEventReportPresence extends FolieEventReportPresenceFigures {
  /** Les personnes venues : billets entrés et entrées sans billet. */
  readonly attended: number;
}

/** **Le bilan d'un événement** (`plan-e5.md`, § 6.5) : billets, porte et recette. */
export interface FolieEventReportView {
  readonly tickets: {
    readonly sold: FolieEventReportTally;
    readonly offered: FolieEventReportTally;
    readonly free: FolieEventReportTally;
    readonly reissued: number;
    readonly refunded: number;
    readonly resold: FolieEventReportResales;
  };
  readonly presence: FolieEventReportPresence;
  readonly revenue: FolieEventReportRevenue;
}
