/**
 * **L'annulation constatée**, sans zod (plan
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * §§ 29–30) : une commande qui ne partira jamais, annulée par l'équipe
 * au-delà de « prête ».
 *
 * Les causes d'une annulation constatée. 🔴 Valeurs écrites en base
 * (`orders.cancellation_observed_cause`, CHECK) et dans le fait
 * `order.cancelled` : irréversibles.
 *
 * - `not_delivered_by_us` — nous ne l'avons ni livrée ni tendue ;
 * - `customer_absent` — le client n'est pas venu, et on ne la facture pas ;
 * - `duplicate` — doublon d'une autre commande, qui, elle, est gardée.
 */
export const OBSERVED_CANCELLATION_CAUSES = [
  "not_delivered_by_us",
  "customer_absent",
  "duplicate",
] as const;
export type ObservedCancellationCause = (typeof OBSERVED_CANCELLATION_CAUSES)[number];
