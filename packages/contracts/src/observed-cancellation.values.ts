/**
 * **L'annulation constatée**, sans zod (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : une commande qui ne partira jamais, annulée par l'équipe
 * au-delà de « prête ».
 *
 * Les causes d'une annulation constatée. 🔴 Valeurs écrites en base
 * (`orders.cancellation_observed_cause`, CHECK) et dans le fait
 * `order.cancelled` : irréversibles.
 *
 * - `not_delivered_by_us` — nous ne l'avons ni livrée ni tendue ;
 * - `customer_absent` — le client n'est pas venu, et on ne la facture pas ;
 * - `duplicate` — doublon d'une autre commande, qui, elle, est gardée ;
 * - `other` — autre chose, que la précision dit : elle est alors obligatoire
 *   (décidé par Hugo le 2026-11-30).
 */
export const OBSERVED_CANCELLATION_CAUSES = [
  "not_delivered_by_us",
  "customer_absent",
  "duplicate",
  "other",
] as const;
export type ObservedCancellationCause = (typeof OBSERVED_CANCELLATION_CAUSES)[number];

/**
 * Jusqu'où la commande est allée dans les ateliers, tel que l'aperçu le lit :
 * pas encore produite, produite, colisée. 🔴 Valeurs rangées dans le `payload`
 * d'une proposition (`accounting_adjustment_proposal.payload`, jsonb) : elles
 * ne se renomment pas.
 */
export const OBSERVED_CANCELLATION_WORKSHOP_STAGES = [
  "not_produced",
  "produced",
  "packed",
] as const;
export type ObservedCancellationWorkshopStage =
  (typeof OBSERVED_CANCELLATION_WORKSHOP_STAGES)[number];

/**
 * Ce que deviendrait la marchandise d'une commande annulée : rendue à la
 * réserve du jour, ou mise de côté pour un jour passé. 🔴 Valeurs rangées dans
 * le `payload` d'une proposition : elles ne se renomment pas.
 */
export const OBSERVED_CANCELLATION_GOODS = ["returned_to_stock", "set_aside"] as const;
export type ObservedCancellationGoods = (typeof OBSERVED_CANCELLATION_GOODS)[number];
