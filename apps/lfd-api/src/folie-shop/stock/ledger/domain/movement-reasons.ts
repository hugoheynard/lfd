/**
 * Les raisons d'un mouvement (`plan-stock.md`, § 5.3) — des valeurs écrites
 * au registre, qui gardent leur nom. Rangées ici par la forme du geste qui
 * les écrit : la base tient en plus le signe de chacune
 * (`stock_movement_reason_signed`).
 */

/** Une entrée dont l'appelant connaît la valeur : un achat reçu, un retour, un kit assemblé. */
export const VALUED_ENTRY_REASONS = [
  "receipt",
  "receipt_damaged",
  "customer_return",
  "return_damaged",
  "kit_assembly",
] as const;
export type ValuedEntryReason = (typeof VALUED_ENTRY_REASONS)[number];

/**
 * Une entrée valorisée au coût moyen du moment : un inventaire positif, ou
 * des pièces reçues hors commande, que personne n'a facturées (§ 5.6).
 */
export const AVERAGE_ENTRY_REASONS = ["count_adjust", "receipt", "receipt_damaged"] as const;
export type AverageEntryReason = (typeof AVERAGE_ENTRY_REASONS)[number];

/** Une sortie, valorisée au coût moyen ; la dernière pièce emporte le reste. */
export const EXIT_REASONS = [
  "write_off",
  "shop_sales",
  "sale",
  "supplier_return",
  "count_adjust",
  "kit_assembly",
] as const;
export type ExitReason = (typeof EXIT_REASONS)[number];

/** Un déplacement : deux jambes de même valeur et de signe opposé, la valeur du stock ne bouge pas. */
export const MOVE_REASONS = ["bin_move", "allocate", "transfer_out", "transfer_in"] as const;
export type MoveReason = (typeof MOVE_REASONS)[number];

export type StockMovementReason =
  ValuedEntryReason | AverageEntryReason | ExitReason | MoveReason | "revaluation";

/**
 * Vrai pour un rangement : la pièce change d'adresse, pas d'emplacement. Le
 * solde de l'emplacement ne bouge pas, et une pièce réservée se range comme
 * une autre — une réservation se tient à l'emplacement, pas à une étagère.
 */
export function staysInLocation(reason: StockMovementReason): boolean {
  return reason === "bin_move";
}
