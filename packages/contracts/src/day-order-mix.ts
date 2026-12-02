import { z } from "zod";

/** `GET /admin/daily-summary/order-mix?date=` — la date de SERVICE, obligatoire. */
export const dayOrderMixQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ"),
});
export type DayOrderMixQuery = z.infer<typeof dayOrderMixQuerySchema>;

/**
 * Un compte de commandes réparti par clientèle. `unknown` : une commande
 * sans clientèle dite (passée avant la colonne) — comptée à part plutôt que
 * rangée au hasard.
 */
export interface OrderAudienceCounts {
  readonly pro: number;
  readonly public: number;
  readonly unknown: number;
  readonly total: number;
}

/** Une ligne du tableau : un point de retrait, ou la livraison. */
export type DayOrderMixRow =
  | {
      readonly kind: "pickup";
      /** Le site figé sur la commande, `null` si le snapshot n'en porte pas. */
      readonly siteId: string | null;
      /** Le nom du point figé à la passation, `null` s'il est illisible. */
      readonly label: string | null;
      readonly counts: OrderAudienceCounts;
    }
  | { readonly kind: "delivery"; readonly counts: OrderAudienceCounts };

/**
 * **Les commandes d'un jour de service, par mode et par clientèle** — le
 * premier bloc de l'onglet J+1 de la Synthèse du jour. Les commandes comptées
 * sont celles que le fournil fabriquera (même règle que le prévisionnel) :
 * le total est le « demain » du tableau de bord.
 */
export interface DayOrderMixView {
  readonly date: string;
  readonly rows: readonly DayOrderMixRow[];
  readonly total: OrderAudienceCounts;
}
