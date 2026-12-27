import { z } from "zod";

/**
 * ── LES HEURES DE COMMANDE ET LA RÉGULARITÉ ────────────────────────────────
 *
 * `GET /admin/growth/order-rhythm?period=&source=&family=&naf=` →
 * `OrderRhythmView`, sous `b2b_growth:read`
 * (`documentation/commandes/heures-et-regularite.md`).
 *
 * Des commandes de sociétés, à l'heure de **passation** à Paris. Celles nées
 * d'un panier récurrent ou planifié n'y sont jamais : leur heure est celle de
 * la machine.
 */
export const ORDER_RHYTHM_PERIODS = ["90", "180", "365"] as const;
export type OrderRhythmPeriod = (typeof ORDER_RHYTHM_PERIODS)[number];
export const DEFAULT_ORDER_RHYTHM_PERIOD: OrderRhythmPeriod = "90";

/** `client` : passées par le client ; `all` : celles que l'équipe a saisies aussi. */
export const ORDER_RHYTHM_SOURCES = ["client", "all"] as const;
export type OrderRhythmSource = (typeof ORDER_RHYTHM_SOURCES)[number];
export const DEFAULT_ORDER_RHYTHM_SOURCE: OrderRhythmSource = "client";

export const orderRhythmQuerySchema = z
  .strictObject({
    period: z
      .enum(ORDER_RHYTHM_PERIODS, "période attendue : 90, 180 ou 365 jours")
      .default(DEFAULT_ORDER_RHYTHM_PERIOD),
    source: z
      .enum(ORDER_RHYTHM_SOURCES, "`client` ou `all` attendu")
      .default(DEFAULT_ORDER_RHYTHM_SOURCE),
    /** Une famille d'activité, par sa clé. */
    family: z.string().min(1, "famille attendue, non vide").optional(),
    /** Un code NAF entier, avec ou sans point. */
    naf: z
      .string()
      .regex(/^\d{2}\.?\d{2}[A-Za-z]$/u, "code NAF attendu, par exemple 56.10A")
      .optional(),
  })
  .refine((query) => query.family === undefined || query.naf === undefined, {
    message: "une famille ou un code NAF, pas les deux",
  });
export type OrderRhythmQuery = z.infer<typeof orderRhythmQuerySchema>;

/** Les commandes d'une heure d'un jour de la semaine ; une case vide manque. */
export interface OrderRhythmCell {
  /** 1 = lundi … 7 = dimanche. */
  readonly weekday: number;
  /** 0 à 23, à Paris. */
  readonly hour: number;
  readonly orders: number;
}

/** Un choix du filtre d'activité, avec les clients qui ont commandé. */
export interface OrderRhythmActivity {
  readonly key: string;
  readonly label: string;
  readonly clients: number;
}

export interface OrderRhythmClient {
  readonly companyId: string;
  readonly name: string;
  /** Vide : aucun code sur la fiche. */
  readonly nafCode: string;
  readonly orders: number;
  /** De 0 à 100 ; `null` : moins de quatre semaines, ou de quatre jours de commande. */
  readonly score: number | null;
  /** Ses jours habituels, 1 = lundi ; vide sans score. */
  readonly habitDays: readonly number[];
  /** L'heure médiane de ses commandes. */
  readonly usualHour: number;
  /** Le jour où il a passé sa dernière commande, `AAAA-MM-JJ`. */
  readonly lastOrderDay: string;
}

export interface OrderRhythmView {
  readonly period: OrderRhythmPeriod;
  readonly source: OrderRhythmSource;
  /** Bornes `AAAA-MM-JJ` comprises. */
  readonly span: { readonly from: string; readonly to: string };
  readonly orders: number;
  readonly cells: readonly OrderRhythmCell[];
  /** Les filtres possibles, sur tous les clients de la période. */
  readonly families: readonly OrderRhythmActivity[];
  readonly nafCodes: readonly OrderRhythmActivity[];
  /** Les plus réguliers d'abord, les clients sans score à la fin. */
  readonly clients: readonly OrderRhythmClient[];
}
