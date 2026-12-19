import type { BillingDetailsState } from "../domain/billing-details.js";

/** Une ligne de la sélection : des places gardées, à leur prix figé. */
export interface FolieEventSelectionLineView {
  readonly id: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly count: number;
  readonly unitPriceCents: number;
  /** Le prix d'une place après la remise du code ; égal au prix figé sans code qui vise ce tarif. */
  readonly paidUnitPriceCents: number;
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
  /** En centimes TTC, sur les prix payés des lignes : la remise du code est déduite. */
  readonly totalCents: number;
  /** Ce que le code retire du total, en centimes TTC ; zéro sans code. */
  readonly discountCents: number;
  /** Le code posé ; `null` : aucun. Ses tarifs visés, cachés compris, sont ouverts à la sélection. */
  readonly promo: FolieEventSelectionPromoView | null;
  /** L'adresse de facturation donnée ; `null` : pas encore — « payer » la demande pour une place payante. */
  readonly billing: BillingDetailsState | null;
}

/** Le code posé sur une sélection, tel que l'acheteur le relit. */
export interface FolieEventSelectionPromoView {
  readonly code: string;
  readonly ticketTypeIds: readonly string[];
}

/** Rendu une seule fois, à l'ouverture : le secret n'est gardé nulle part. */
export interface FolieEventSelectionOpenedView {
  readonly id: string;
  readonly secret: string;
  readonly expiresAt: string;
}
