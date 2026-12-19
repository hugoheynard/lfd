/** Une ligne de la sélection : des places gardées, à leur prix figé. */
export interface FolieEventSelectionLineView {
  readonly id: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly count: number;
  readonly unitPriceCents: number;
  /** Le taux de TVA figé avec le prix (`5.5`) ; `null` : un tarif gratuit sans taux. */
  readonly vatRatePercent: number | null;
}

/** Ce que l'acheteur relit de sa sélection (`plan-e4.md`, § 9). */
export interface FolieEventSelectionView {
  readonly id: string;
  /** `expired` dès l'échéance passée, même avant que le balayage ne rende ses places. */
  readonly state: "open" | "paying" | "paid" | "expired";
  readonly expiresAt: string;
  readonly lines: readonly FolieEventSelectionLineView[];
  /** En centimes TTC, sur les prix figés des lignes. */
  readonly totalCents: number;
}

/** Rendu une seule fois, à l'ouverture : le secret n'est gardé nulle part. */
export interface FolieEventSelectionOpenedView {
  readonly id: string;
  readonly secret: string;
  readonly expiresAt: string;
}
