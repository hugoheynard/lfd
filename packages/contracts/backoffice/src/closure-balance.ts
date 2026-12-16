import type { BlockedRevenueClientView } from "./blocked-revenue.js";
import type { CollectionExclusionReasonView } from "./collection-batch.js";

/**
 * **Le bilan d'une clôture** (demandé par Hugo le 2026-12-15) : sur ce qu'on a
 * facturé, combien rentre, et pourquoi pas le reste. Chaque facture est dans
 * UNE case. Types seulement. Montants TTC en centimes.
 */

/**
 * - `in_collection` — dans un fichier de prélèvement, ou qui y entrera ;
 * - `transfer_received` / `transfer_expected` / `transfer_overdue` — au virement ;
 * - `settled` — réglée autrement ;
 * - `not_collectable` — aucun fichier ne peut la prendre (`reason` dit pourquoi) ;
 * - `rejected` — revenue de la banque, pas encore traitée ;
 * - `to_check` — aucun des cas ci-dessus : à regarder ;
 * - `written_off` / `cancelled` / `nothing_due` — plus rien n'est attendu.
 */
export type ClosureBalanceCaseName =
  | "in_collection"
  | "transfer_received"
  | "transfer_expected"
  | "transfer_overdue"
  | "settled"
  | "not_collectable"
  | "rejected"
  | "to_check"
  | "written_off"
  | "cancelled"
  | "nothing_due";

export interface ClosureBalanceCaseView {
  readonly name: ClosureBalanceCaseName;
  /** Sous `not_collectable` ; `null` sinon. */
  readonly reason: CollectionExclusionReasonView | null;
  readonly amountCents: number;
  readonly invoiceCount: number;
  readonly clients: readonly BlockedRevenueClientView[];
}

export interface ClosureBalanceView {
  /** Les factures émises, et celles qui partiront : la somme des cases. */
  readonly totalCents: number;
  readonly invoiceCount: number;
  /** La part pas encore émise : au-dessus de zéro, le bilan est une prévision. */
  readonly forecastCents: number;
  /** Ce qui ne rentre pas : pas prélevable, rejeté, en retard, perdu, à vérifier. */
  readonly missingCents: number;
  readonly cases: readonly ClosureBalanceCaseView[];
  /** Hors du total : des factures retenues, et des devis de période. */
  readonly retainedCents: number;
  readonly quotedCents: number;
}
