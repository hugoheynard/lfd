import { z } from "zod";

/**
 * **Le taux de commandes sans rattrapage** — la part des commandes servies
 * d'une période qui sont allées au bout par le flux d'exploitation, sans
 * aucun geste rattrapé après coup
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`). Sous `b2b_accounting_adjustments:read`.
 */

/** Une période demandée ne dépasse pas ces jours : au-delà, la demande est refusée. */
export const FLOW_RATE_MAX_DAYS = 400;

/** La courbe couvre ces semaines, la semaine en cours comprise. */
export const FLOW_RATE_WEEKS = 12;

/** Comment part une commande : retrait au comptoir ou livraison en tournée. */
export const FLOW_RATE_FULFILLMENTS = ["pickup", "delivery"] as const;
export type FlowRateFulfillment = (typeof FLOW_RATE_FULFILLMENTS)[number];

/**
 * Comment se règle une commande : `account` — hors ligne, hors boutique (la
 * facture du mois) ; `card` — en ligne ; `shop_till` — à la caisse de la
 * boutique, avant ou au retrait (un prépayé boutique passe par la même
 * caisse) ; `third_party_app` — par une application tierce ; `billed_outside` —
 * facturée hors de l'application.
 */
export const FLOW_RATE_SETTLEMENTS = [
  "account",
  "card",
  "shop_till",
  "third_party_app",
  "billed_outside",
] as const;
export type FlowRateSettlement = (typeof FLOW_RATE_SETTLEMENTS)[number];

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const DAY_MS = 24 * 60 * 60 * 1000;

const daySchema = z.iso.date("date attendue au format AAAA-MM-JJ");

/** Le nombre de jours de `from` à `to`, lus comme des jours civils. */
function daysFrom(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS;
}

/**
 * `GET admin/accounting/adjustments/flow-rate?from=&to=` — la période
 * `[from, to[`, en jours de Paris. `to` suit `from`, et la période tient en
 * {@link FLOW_RATE_MAX_DAYS} jours : une demande plus large est un refus, pas
 * une période ramenée au plafond — l'écran croirait avoir tout compté.
 */
export const flowRateQuerySchema = z
  .object({ from: daySchema, to: daySchema })
  .superRefine((query, issues) => {
    if (!DAY_PATTERN.test(query.from) || !DAY_PATTERN.test(query.to)) {
      return;
    }
    const days = daysFrom(query.from, query.to);
    if (days <= 0) {
      issues.addIssue({
        code: "custom",
        path: ["to"],
        message: `La fin de la période (${query.to}) doit suivre son début (${query.from}).`,
      });
    } else if (days > FLOW_RATE_MAX_DAYS) {
      issues.addIssue({
        code: "custom",
        path: ["to"],
        message: `La période couvre ${String(days)} jours ; elle en tient ${String(FLOW_RATE_MAX_DAYS)} au plus. Choisissez une période plus courte.`,
      });
    }
  });
export type FlowRateQuery = z.infer<typeof flowRateQuerySchema>;

/**
 * **Les comptes d'un taux.** Une commande compte une fois : rattrapée si elle
 * a reçu au moins un geste, en souffrance si elle n'en a reçu aucun mais
 * n'est pas remise ou garde un arrêt ouvert, passée sinon. Une commande que
 * le client n'est pas venu retirer (`no_show`, déclarée au comptoir) est
 * passée. Un taux ne se lit jamais sans ses comptes.
 */
export interface FlowRateCountsView {
  /** Le dénominateur : jour demandé dans la période et passé, ni brouillon ni annulée. */
  readonly served: number;
  readonly adjusted: number;
  readonly suffering: number;
  /** `served − adjusted − suffering`. */
  readonly passed: number;
  /** En pour cent, arrondi à l'unité ; `null` sans commande servie — jamais 100 % par défaut. */
  readonly rate: number | null;
}

/**
 * Un geste tracé, ou un motif : combien de fois, sur combien de commandes.
 * Le code est celui de la trace (`accounting_adjustment`) : un geste neuf
 * apparaît ici sans que le contrat change.
 */
export interface FlowRateGestureView {
  readonly gesture: string;
  readonly gestures: number;
  readonly orders: number;
}

export interface FlowRateReasonView {
  readonly reasonCode: string;
  readonly gestures: number;
  readonly orders: number;
}

export interface FlowRateFulfillmentView extends FlowRateCountsView {
  readonly fulfillment: FlowRateFulfillment;
}

export interface FlowRateSettlementView extends FlowRateCountsView {
  readonly settlement: FlowRateSettlement;
}

/** Ce qui dit où ça casse : par geste, par motif, par mode. */
export interface FlowRateDetailView {
  /** Les gestes tracés sur les commandes servies, du plus fréquent au moins fréquent. */
  readonly byGesture: readonly FlowRateGestureView[];
  readonly byReason: readonly FlowRateReasonView[];
  /** Toujours les deux modes, dans l'ordre de {@link FLOW_RATE_FULFILLMENTS}. */
  readonly byFulfillment: readonly FlowRateFulfillmentView[];
  /** Toujours les trois règlements, dans l'ordre de {@link FLOW_RATE_SETTLEMENTS}. */
  readonly bySettlement: readonly FlowRateSettlementView[];
}

/** Une semaine de la courbe, du lundi au dimanche (Paris). */
export interface FlowRateWeekView extends FlowRateCountsView {
  /** `AAAA-MM-JJ` — le lundi. */
  readonly weekStart: string;
  /** `false` : la semaine finit avant le jour de mesure ; ses comptes sont à zéro. */
  readonly measured: boolean;
}

/** `GET admin/accounting/adjustments/flow-rate` — le taux d'une période, son détail et sa courbe. */
export interface FlowRateView extends FlowRateCountsView {
  /** `AAAA-MM-JJ` — la période demandée, `[from, to[`. */
  readonly from: string;
  readonly to: string;
  /**
   * `AAAA-MM-JJ` — le jour (Paris) depuis lequel les rattrapages sont tracés.
   * Une période qui commence avant est comptée à partir de lui : « mesuré
   * depuis le … ».
   */
  readonly measuredFrom: string;
  /** `false` : la période finit avant le jour de mesure — « non mesuré », comptes à zéro. */
  readonly measured: boolean;
  /**
   * Les jours réellement comptés, `[from, to[` : la période bornée au jour de
   * mesure et à aujourd'hui (une commande du jour n'entre qu'au lendemain).
   * `null` quand la période n'est pas mesurée.
   */
  readonly counted: { readonly from: string; readonly to: string } | null;
  readonly detail: FlowRateDetailView;
  /** Les {@link FLOW_RATE_WEEKS} dernières semaines, de la plus ancienne à la semaine en cours. */
  readonly curve: readonly FlowRateWeekView[];
}
