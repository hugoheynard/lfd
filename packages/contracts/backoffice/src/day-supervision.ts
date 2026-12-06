import { z } from "zod";

import {
  fulfillmentMethodSchema,
  fulfillmentSourceSchema,
  orderSaleUnitSchema,
  orderSupplySchema,
} from "@lfd/contracts";

/**
 * Contrat de fil de la **Supervision du jour** : où en est chaque commande d'une
 * date de service, entre la passation et le retrait, et lesquelles sont en
 * retard (`documentation/supervision/architecture-supervision-du-jour.md`).
 *
 * Servi sous `b2b_supervision:read`. 🔴 **Aucun montant, aucun contact** : un
 * champ ajouté ici s'ajoute à ce que lit, de TOUS les clients du jour —
 * particuliers compris —, quelqu'un qui n'a pas forcément `b2b_orders`.
 */

/**
 * La date de service supervisée, `AAAA-MM-JJ`. **Facultative** depuis le
 * 2026-09-25 : absente, le serveur rend le jour courant de SON horloge, à
 * l'heure de Paris — l'horloge du poste n'est pas une autorité (plan §5).
 */
export const daySupervisionQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ")
    .optional(),
});
export type DaySupervisionQuery = z.infer<typeof daySupervisionQuerySchema>;

/**
 * L'étape affichée d'une commande. `in_production` couvre `confirmed` et
 * `in_production` ; `handed_over` est « retirée » ou « livrée » selon
 * l'acheminement. `cancelled` est à part, jamais en retard.
 */
export const supervisionStageSchema = z.enum([
  "placed",
  "in_production",
  "ready",
  "handed_over",
  "cancelled",
]);
export type SupervisionStage = z.infer<typeof supervisionStageSchema>;

/**
 * La règle qui signale un retard. Elles ne jugent QUE les créneaux promis — une
 * heure d'ouverture recopiée n'est pas une promesse.
 *
 * - `not_handed_over_after_window` : le créneau est passé, la commande n'est
 *   ni retirée ni livrée ;
 * - `not_ready_before_window` : le créneau approche, la commande n'est pas
 *   prête.
 */
export const latenessRuleSchema = z.enum([
  "not_handed_over_after_window",
  "not_ready_before_window",
]);
export type LatenessRule = z.infer<typeof latenessRuleSchema>;

/** Le créneau tel que convenu, avec sa provenance — `default` = heure d'ouverture. */
export const supervisionWindowSchema = z.object({
  start: z.string().nullable(),
  end: z.string(),
  source: fulfillmentSourceSchema,
});
export type SupervisionWindow = z.infer<typeof supervisionWindowSchema>;

/** Le compte par étape, pour UN acheminement. Les annulées sont à part. */
export const supervisionFlowSchema = z.object({
  fulfillmentMethod: fulfillmentMethodSchema,
  placed: z.number().int().nonnegative(),
  inProduction: z.number().int().nonnegative(),
  ready: z.number().int().nonnegative(),
  handedOver: z.number().int().nonnegative(),
  cancelled: z.number().int().nonnegative(),
  /**
   * Parmi `cancelled`, celles annulées APRÈS l'arrêt du plan (plan A1, lot
   * A1.3) : le fournil les a gardées au compte à produire, le colisage a
   * retiré leur feuille. Le compteur explique un compte plus grand que les
   * feuilles.
   */
  cancelledAfterPlan: z.number().int().nonnegative(),
});
export type SupervisionFlow = z.infer<typeof supervisionFlowSchema>;

/**
 * Une commande en retard. `customerName` est le NOM seul — la société, sinon la
 * personne —, jamais un e-mail ni un téléphone ; `null` si aucun nom n'est
 * connu. `orderId` sert au lien vers la commande, que l'écran n'ouvre qu'à qui
 * a `b2b_orders:read`.
 */
export const lateOrderSchema = z.object({
  orderId: z.string().min(1),
  reference: z.string(),
  customerName: z.string().nullable(),
  fulfillmentMethod: fulfillmentMethodSchema,
  /**
   * « Sur stock » (`shelf`, plan du jour J, lot L6) : prise dans la vitrine,
   * jamais au four. `planned` à la lecture d'un serveur d'avant le champ.
   */
  supply: orderSupplySchema.default("planned"),
  window: supervisionWindowSchema,
  stage: supervisionStageSchema,
  rule: latenessRuleSchema,
});
export type LateOrder = z.infer<typeof lateOrderSchema>;

/**
 * Une commande dont le colisage a signalé un manque et qui attend une décision
 * (lot E6a, plan E6 (`documentation/commandes/bon-de-livraison.md`) § 3) — « Manque
 * signalé — décision attendue ». Lecture seule : la décision se prend sur la
 * fiche commande (E6b). `reportedAt` : l'instant du signalement en vigueur, ISO.
 */
export const shortfallAwaitingDecisionSchema = z.object({
  orderId: z.string().min(1),
  reference: z.string(),
  customerName: z.string().nullable(),
  fulfillmentMethod: fulfillmentMethodSchema,
  /** « Sur stock » (`shelf`, plan du jour J, lot L6) ; `planned` d'un serveur d'avant. */
  supply: orderSupplySchema.default("planned"),
  reportedAt: z.string(),
  /** Les lignes manquantes, figées au signalement : le dû et ce qui est au bac. */
  lines: z.array(
    z.object({
      sku: z.string(),
      productName: z.string(),
      due: z.number().int().nonnegative(),
      packed: z.number().int().nonnegative(),
      /** `due` et `packed` sont des grammes si `weight` (`vente-au-poids.md`, P6). */
      saleUnit: orderSaleUnitSchema,
    }),
  ),
});
export type ShortfallAwaitingDecision = z.infer<typeof shortfallAwaitingDecisionSchema>;

/** La vue d'un jour. `asOf` est l'instant de lecture, ISO — l'horloge du serveur. */
export const daySupervisionViewSchema = z.object({
  date: z.string(),
  asOf: z.string(),
  flow: z.array(supervisionFlowSchema),
  late: z.array(lateOrderSchema),
  /** Les commandes du jour au manque signalé, par numéro (E6a). */
  awaitingDecision: z.array(shortfallAwaitingDecisionSchema),
  /**
   * Les commandes du jour prises « sur stock » (`shelf`, plan du jour J, lot
   * L6), annulées comprises — que les colonnes du colisage et du retrait, qui
   * lisent des files d'autres blocs, marquent sans connaître `supply`. Vide
   * d'un serveur d'avant le champ (2026-11-02 : le badge n'apparaissait que
   * sur une commande en retard).
   */
  shelfOrderIds: z.array(z.string().min(1)).default([]),
  /** Les commandes OUVERTES sans date de service : elles n'appartiennent à aucun jour, et attendent encore un geste. */
  undated: z.number().int().nonnegative(),
});
export type DaySupervisionView = z.infer<typeof daySupervisionViewSchema>;
