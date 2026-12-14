import { z } from "zod";

/**
 * **Le compte à rebours du fournil** — pour une journée, ce qui doit être sorti
 * de chaque produit avant chaque heure, cumulé (plan
 * `documentation/fournil/le-previsionnel.md`, V0 et §7.2 :
 * « l'échéance mène »).
 *
 * Lecture seule, et **prévision** : servi par `GET
 * /admin/production/batch/:date/due-thresholds`, calculé à la lecture sur les
 * commandes du plan. Une journée close n'a plus de commandes au plan : ses
 * seuils figés viendront avec le lot V1.
 *
 * L'heure d'un seuil est l'échéance de la commande — le début de sa fenêtre
 * s'il y en a un, sinon sa fin — moins la marge de son mode (livraison ou
 * retrait), ramenée à `00:00` au plus tôt. Aucun montant, aucun client.
 */

/**
 * - `deadline` : « `cumulative` avant `before` » ;
 * - `undated` : les commandes sans échéance — toujours le dernier seuil, à
 *   SIGNALER à l'écran ;
 * - `day` : tranches fixes sans heure réglée — un seul seuil, la journée (une
 *   marge non réglée compte pour zéro depuis le 2026-10-28, elle ne le rend plus) ;
 * - `before_first` : en tranches fixes, des besoins attendus AVANT la première
 *   tranche (`before` = la première tranche) — à SIGNALER à l'écran, avec
 *   `earliest`, l'heure du plus pressé (plan `fournil/le-previsionnel.md`, §2.1).
 */
export const dueThresholdKindSchema = z.enum(["deadline", "undated", "day", "before_first"]);
export type DueThresholdKind = z.infer<typeof dueThresholdKindSchema>;

export const dueThresholdSchema = z.object({
  kind: dueThresholdKindSchema,
  /** `HH:mm` pour `deadline`, `null` sinon. */
  before: z
    .string()
    .regex(/^\d{2}:\d{2}$/u)
    .nullable(),
  /** Ce que ce seuil ajoute au précédent. */
  quantity: z.number().int().nonnegative(),
  /** Ce qui doit être sorti avant ce seuil, tout compris. */
  cumulative: z.number().int().nonnegative(),
  /** `before_first` seulement : l'heure du besoin le plus pressé, `HH:mm`. */
  earliest: z
    .string()
    .regex(/^\d{2}:\d{2}$/u)
    .optional(),
});
export type DueThresholdView = z.infer<typeof dueThresholdSchema>;

export const productionDueThresholdLineSchema = z.object({
  sku: z.string(),
  /** Le nom figé à la commande. */
  productName: z.string(),
  total: z.number().int().nonnegative(),
  /** Triés par heure croissante ; `undated`, s'il existe, en dernier. */
  thresholds: z.array(dueThresholdSchema),
});
export type ProductionDueThresholdLine = z.infer<typeof productionDueThresholdLineSchema>;

export const productionDueThresholdsViewSchema = z.object({
  /** `AAAA-MM-JJ`. */
  date: z.string(),
  /**
   * Les marges réglées, en minutes ; `null` = non réglée. Rendues pour que
   * l'écran dise POURQUOI il n'y a qu'un seuil `day`, et à côté de quoi lire
   * la mesure (§7.1).
   */
  deliveryMarginMinutes: z.number().int().nonnegative().nullable(),
  pickupMarginMinutes: z.number().int().nonnegative().nullable(),
  /**
   * Le mode des tranches (plan `fournil/le-previsionnel.md`) et les heures qui
   * rangent : en mode fixe les heures réglées, en mode vagues leurs heures de
   * début, vides en mode calculé. Les `lines` sont DÉJÀ rangées selon lui.
   */
  trancheMode: z.enum(["fixed", "computed", "waves"]),
  fixedTranches: z.array(z.string()),
  /**
   * Le nom de chaque tranche, par heure de début `HH:mm` (« 05:00 » →
   * « Matin ») : rempli en mode vagues seulement, vide sinon. L'écran lit
   * `trancheLabels[before] ?? before` (`fournil/plan-tranches-nommees.md`).
   * Facultatif dans le schéma pour les fixtures ; le serveur l'émet toujours.
   */
  trancheLabels: z.record(z.string(), z.string()).optional(),
  /** Triées par SKU : un ordre stable. L'ordre d'affichage appartient à l'écran. */
  lines: z.array(productionDueThresholdLineSchema),
});
export type ProductionDueThresholdsView = z.infer<typeof productionDueThresholdsViewSchema>;
