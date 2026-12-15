import type { CollectionExclusionReasonView } from "./collection-batch.js";

/**
 * **L'argent bloqué d'une société** (demandé par Hugo le 2026-12-15) : ce
 * qu'on n'a pas pu facturer, ce qui est facturé mais ne peut pas être prélevé,
 * et ce qui le sera si rien n'est corrigé. Calculé à chaque lecture, jamais
 * rangé. Types seulement. Montants TTC en centimes.
 */

/**
 * - `not_invoiced` — la clôture est passée et la facture n'est pas partie ;
 * - `not_collectable` — la facture est émise, aucun fichier ne peut la prélever ;
 * - `upcoming` — pas encore facturé : bloquera si rien n'est corrigé d'ici là.
 */
export type BlockedRevenueStageView = "not_invoiced" | "not_collectable" | "upcoming";

/** La raison. Une VALEUR : stable ; les mots sont à l'écran. */
export type BlockedRevenueReasonView =
  /** La fiche du client, ou la société émettrice, n'a pas tout ce qu'une facture exige. */
  | "payer_incomplete"
  | "order_delivery_unknown"
  | "order_unsettled"
  | "order_not_pointed"
  | "adjustment_pending"
  /** En partie livré : il se facture au sort du reste. */
  | "awaiting_remainder"
  /** Retenue à sa clôture pour une cause qui n'est plus là : à émettre. */
  | "retained_at_closure"
  | Exclude<CollectionExclusionReasonView, "in_house_payer">;

/** Un client touché par une raison. */
export interface BlockedRevenueClientView {
  readonly companyId: string;
  readonly name: string;
  readonly amountCents: number;
}

/** Une raison, son montant et ses clients, du plus gros au plus petit. */
export interface BlockedRevenueLineView {
  readonly stage: BlockedRevenueStageView;
  readonly reason: BlockedRevenueReasonView;
  readonly amountCents: number;
  readonly clients: readonly BlockedRevenueClientView[];
}

/** `GET admin/accounting/collection-procedure/blocked-revenue?legalEntityId=` */
export interface BlockedRevenueView {
  readonly notInvoicedCents: number;
  readonly notCollectableCents: number;
  /** `notInvoicedCents + notCollectableCents` : l'argent bloqué aujourd'hui. */
  readonly blockedCents: number;
  /** À part, hors de `blockedCents` : encore corrigeable. */
  readonly upcomingCents: number;
  /** Par étape, puis par montant décroissant. */
  readonly lines: readonly BlockedRevenueLineView[];
  /**
   * `false` : le prélèvement n'est pas encore en service pour la société ; ce
   * qui n'est pas prélevable n'est alors pas jugé, et les zéros ne disent rien.
   */
  readonly collectionJudged: boolean;
}
