import { z } from "zod";

import { pointageMonthQuerySchema, type PointageOrderView } from "./accounting-pointage.js";

/**
 * **Le pointage des commandes d'un restaurant** (voir
 * `documentation/comptabilite/facturation/commandes-a-zero-et-offertes.md`,
 * § 8) — à part du pointage par clôture : un restaurant n'a pas de clôture
 * de facturation, sa fenêtre est le mois civil de Paris. Lecture sous
 * `b2b_accounting_adjustments:read`, pointage sous `:write`.
 */

/** `GET admin/accounting/adjustments/in-house?month=AAAA-MM` — un mois de commandes internes. */
export const inHousePointageQuerySchema = z.object({
  month: pointageMonthQuerySchema.shape.month,
});
export type InHousePointageQuery = z.infer<typeof inHousePointageQuerySchema>;

/**
 * Une commande interne du mois, sous la forme d'un bon (`totalCents` à zéro,
 * jamais tenue de retenir une facture) : son jour de service et sa valeur en
 * plus. Écarts possibles : `delivery_unknown` (pas encore remise),
 * `open_stop`, `proposal_pending`.
 */
export interface InHouseOrderView extends PointageOrderView {
  /** `AAAA-MM-JJ` (Paris) : le jour de service demandé. */
  readonly servedOn: string;
  /** La valeur gardée (`offered_total_cents`), TTC en centimes ; `null` : non gardée. */
  readonly offeredValueCents: number | null;
  /** La TVA de cette valeur (`offered_vat_cents`), en centimes ; `null` : non gardée. */
  readonly offeredVatCents: number | null;
  /**
   * Cette TVA par taux (`offered_vat_shares`), triée par taux. Toujours
   * remplie : une valeur absente ou incohérente fait refuser la lecture du
   * mois plutôt que d'y montrer un total faux.
   */
  readonly offeredVatByRate: readonly InHouseVatByRateView[];
}

/** La TVA d'un taux, en centimes. `rate` en pourcentage (`5.5`). */
export interface InHouseVatByRateView {
  readonly rate: number;
  readonly vatCents: number;
}

/**
 * Ce que les commandes internes d'un restaurant valaient sur le mois, non
 * annulées : la somme des valeurs gardées, en centimes entiers, sans arrondi.
 * Le HT se déduit au total (TTC − TVA) : la commande ne garde pas de HT par
 * taux.
 */
export interface InHouseMonthValueView {
  readonly htCents: number;
  readonly vatByRate: readonly InHouseVatByRateView[];
  readonly ttcCents: number;
}

/** Un restaurant et ses commandes internes du mois. */
export interface InHouseRestaurantView {
  readonly companyId: string;
  readonly legalName: string;
  readonly tradeName: string | null;
  /** Ses commandes pas encore pointées, écarts compris. */
  readonly toPoint: number;
  readonly orders: readonly InHouseOrderView[];
  /** Le total du mois sur ses commandes. */
  readonly monthValue: InHouseMonthValueView;
}

export interface InHousePointageView {
  /** `AAAA-MM`. */
  readonly month: string;
  readonly restaurants: readonly InHouseRestaurantView[];
}

/**
 * `POST admin/accounting/adjustments/in-house/:month/restaurants/:companyId/pointage`
 * — pointer ces commandes du restaurant, en un geste. Refusé EN ENTIER si
 * l'une n'est pas une interne de ce restaurant dans ce mois, n'est pas
 * remise, est sur un arrêt ouvert ou attend une proposition ; une commande
 * déjà pointée est ignorée. La borne du lot est jugée par la commande.
 */
export const pointInHouseOrdersPayloadSchema = z.strictObject({
  orderIds: z.array(z.string().min(1)).min(1),
  note: z.string().default(""),
});
export type PointInHouseOrdersPayload = z.infer<typeof pointInHouseOrdersPayloadSchema>;
