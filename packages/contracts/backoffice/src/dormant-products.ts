import { z } from "zod";

/**
 * ── LA SANTÉ DU CATALOGUE : ce qui dort ─────────────────────────────────────
 *
 * `GET /admin/growth/products/dormant?days=N` → `DormantProductsView`, sous
 * `b2b_growth:read` (`documentation/commandes/plan-analytics-produit.md`, Q3).
 *
 * Servi = article du catalogue non retiré, hors articles réservés aux
 * opérations. « Commandé » = une commande du périmètre du chiffre d'affaires,
 * sans borne de date.
 */
export const DEFAULT_DORMANT_DAYS = 30;
/** Au-delà, la question n'est plus « qu'est-ce qui dort » mais « qu'est-ce qui a existé ». */
export const MAX_DORMANT_DAYS = 3650;

export const dormantProductsQuerySchema = z.strictObject({
  days: z.coerce
    .number("nombre de jours attendu")
    .int("nombre de jours entier attendu")
    .min(1, "au moins un jour")
    .max(MAX_DORMANT_DAYS, `au plus ${String(MAX_DORMANT_DAYS)} jours`)
    .optional(),
});
export type DormantProductsQuery = z.infer<typeof dormantProductsQuerySchema>;

export interface DormantProduct {
  readonly sku: string;
  readonly name: string;
  readonly familyName: string;
  /** Jour d'arrivée au catalogue, à Paris : un produit arrivé hier n'est pas accusé. */
  readonly receivedOn: string;
}

export interface AsleepProduct extends DormantProduct {
  /** Jour de passation à Paris de sa dernière commande. */
  readonly lastOrderedOn: string;
}

export interface DormantProductsView {
  readonly days: number;
  /** Une commande passée avant ce jour (exclu) ne réveille plus le produit. */
  readonly since: string;
  /** Jamais commandés, du plus anciennement arrivé au plus récent. */
  readonly neverOrdered: readonly DormantProduct[];
  /** Commandés, mais pas depuis `days` jours, du plus endormi au moins endormi. */
  readonly asleep: readonly AsleepProduct[];
}
