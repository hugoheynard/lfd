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

const MAX_WEEKS = 12;
const DAYS_IN_WEEK = 7;

/**
 * `GET /admin/daily-summary/regular-absentees?date=&minDaysPerWeek=&weeks=` —
 * le seuil de régularité est un paramètre de l'écran : « au moins
 * `minDaysPerWeek` jours de commande par semaine, en moyenne sur `weeks`
 * semaines ».
 */
export const regularAbsenteesQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ"),
  minDaysPerWeek: z.coerce.number().min(0.5).max(DAYS_IN_WEEK).default(3),
  weeks: z.coerce.number().int().min(1).max(MAX_WEEKS).default(4),
});
export type RegularAbsenteesQuery = z.infer<typeof regularAbsenteesQuerySchema>;

/** Un compte régulier sans commande pour le jour demandé. */
export interface RegularAbsenteeView {
  readonly companyId: string;
  readonly reference: string;
  readonly name: string;
  /** Jours de service distincts commandés dans la fenêtre. */
  readonly orderedDays: number;
  /** Moyenne de jours de commande par semaine sur la fenêtre. */
  readonly daysPerWeek: number;
  /** Le dernier jour de service commandé, `AAAA-MM-JJ`. */
  readonly lastServiceDay: string;
}

export interface RegularAbsenteesView {
  readonly date: string;
  readonly minDaysPerWeek: number;
  readonly weeks: number;
  /** Combien de comptes passent le seuil, absents ou non. */
  readonly regularCount: number;
  /** Les plus réguliers d'abord. */
  readonly absentees: readonly RegularAbsenteeView[];
}
