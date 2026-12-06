import {
  addMinutes,
  localToInstant,
  type FulfillmentMethod,
  type OrderStatus,
} from "@lfd/contracts";
import { type LatenessRule, type SupervisionStage } from "@lfd/backoffice-contracts";

import type { SupervisedOrder } from "../ports/day-supervision.reader.js";
import type { HandoverQueueWindow } from "../ports/order.reader.js";
import { takenFromShelf } from "../value-objects/order-supply.js";

/**
 * **Les règles de la Supervision du jour**, en fonctions pures
 * (`documentation/supervision/architecture-supervision-du-jour.md`, « Serveur »).
 *
 * Elles ne lisent que la commande, sa date de service et l'instant qu'on leur
 * passe — jamais le mur : le temps vient du `Clock`, par l'appelant.
 */

/**
 * La marge avant un créneau promis à laquelle une commande devrait être prête,
 * en minutes.
 *
 * ⚠️ Valeur proposée le 2026-09-25, à confirmer par Hugo. Le plan la laisse
 * réglable dans un lot suivant ; elle reste une constante tant qu'il ne l'a pas
 * tranchée.
 */
export const READY_BEFORE_WINDOW_MINUTES = 60;

/** Les étapes où une commande n'est pas encore prête. */
const NOT_READY: ReadonlySet<SupervisionStage> = new Set(["placed", "in_production"]);

/** Les étapes qui ne sont jamais en retard : c'est fait, ou c'est abandonné. */
const SETTLED: ReadonlySet<SupervisionStage> = new Set(["handed_over", "cancelled"]);

/** L'ordre des lignes de flux à l'écran. */
const METHODS: readonly FulfillmentMethod[] = ["pickup", "delivery"];

/**
 * L'étape affichée d'un statut, ou `null` pour un brouillon — qui n'est pas une
 * commande.
 *
 * `in_production` n'est écrit par aucun handler (vérifié le 2026-09-25) ; une
 * ligne héritée qui le porterait est comptée en production, avec `confirmed`.
 */
export function stageOf(status: OrderStatus): SupervisionStage | null {
  return STAGE_OF_STATUS[status];
}

const STAGE_OF_STATUS: Readonly<Record<OrderStatus, SupervisionStage | null>> = {
  draft: null,
  placed: "placed",
  confirmed: "in_production",
  in_production: "in_production",
  ready: "ready",
  // Plan E7 reliquat (L5a) : le jour de la commande voit SON envoi, le rang 1,
  // et il est parti. Le reste se supervise à son jour (L7, L8), jamais ici.
  partially_handed_over: "handed_over",
  fulfilled: "handed_over",
  cancelled: "cancelled",
  // Non retirée : close sans remise, abandonnée comme une annulée.
  no_show: "cancelled",
};

/**
 * **L'étape d'une commande telle que la Supervision la montre** : celle de son
 * statut, sauf pour une commande prise sur la vitrine (plan
 * `documentation/limites-de-commande/jour-meme-sur-stock.md`, lot
 * L1). Celle-ci n'entre jamais au plan et reste `placed` jusqu'à sa remise ;
 * sa marchandise est pourtant déjà en vitrine. Elle se montre donc PRÊTE —
 * jamais en attente ni en préparation, et jamais « pas prête avant le
 * créneau ».
 */
export function supervisedStageOf(order: SupervisedOrder): SupervisionStage | null {
  const stage = stageOf(order.status);
  return takenFromShelf(order.supply) && stage !== null && NOT_READY.has(stage) ? "ready" : stage;
}

/**
 * La règle qui signale une commande en retard, ou `null`.
 *
 * 🔴 **Seul un créneau PROMIS est jugé** : `window` non nul et
 * `source ≠ "default"`. Une heure d'ouverture recopiée n'a été promise à
 * personne, et la juger ferait sonner des retards sur des commandes à qui l'on
 * n'a rien dit.
 *
 * Le créneau dépassé prime sur l'approche : une commande pas prête après la
 * fin de son créneau est d'abord une commande pas retirée.
 *
 * Une heure qui n'existe pas ce jour-là (passage à l'heure d'été) rend
 * `localToInstant` nul : la règle qui en dépend ne juge pas, plutôt que
 * d'inventer un instant.
 *
 * `lateToleranceMinutes` (Hugo, 2026-11-03) : le créneau n'est dépassé qu'une
 * fois sa fin passée de cette tolérance — un retard ne sonne plus à la
 * première minute. Réglée en admin, elle vient de l'appelant ; `0` rend la
 * règle d'avant. Seul le créneau dépassé l'applique : « pas prête avant le
 * créneau » juge l'ouverture, pas la fin.
 */
export function latenessOf(
  stage: SupervisionStage,
  window: HandoverQueueWindow | null,
  day: string,
  now: Date,
  lateToleranceMinutes: number,
): LatenessRule | null {
  if (window === null || window.source === "default" || SETTLED.has(stage)) {
    return null;
  }
  const end = localToInstant(day, window.end);
  if (end !== null && now > addMinutes(end, lateToleranceMinutes)) {
    return "not_handed_over_after_window";
  }
  if (!NOT_READY.has(stage)) {
    return null;
  }
  const opening = localToInstant(day, window.start ?? window.end);
  if (opening !== null && now > addMinutes(opening, -READY_BEFORE_WINDOW_MINUTES)) {
    return "not_ready_before_window";
  }
  return null;
}

/** Le compte par étape d'un acheminement. */
export interface StageCounts {
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly placed: number;
  readonly inProduction: number;
  readonly ready: number;
  readonly handedOver: number;
  readonly cancelled: number;
  /** Parmi les annulées, celles retirées des ateliers après l'arrêt (plan A1, lot A1.3). */
  readonly cancelledAfterPlan: number;
}

/** Une commande en retard, avec la règle qui la signale. */
export interface LateEntry {
  readonly order: SupervisedOrder;
  readonly window: HandoverQueueWindow;
  readonly stage: SupervisionStage;
  readonly rule: LatenessRule;
}

/** Ce que la Supervision dit d'un jour. */
export interface DaySupervision {
  readonly flow: readonly StageCounts[];
  readonly late: readonly LateEntry[];
}

/**
 * Le flux et les retards d'une journée. Les brouillons sont écartés ; les deux
 * acheminements ont toujours leur ligne, même vide — une ligne absente ne dit
 * pas « zéro ».
 *
 * `withdrawnAfterPlan` : les commandes dont le colisage a retiré la feuille
 * (plan A1, lot A1.3) — comptées à part parmi les annulées, parce qu'elles
 * restent au compte à produire.
 */
export function superviseDay(
  day: string,
  orders: readonly SupervisedOrder[],
  now: Date,
  lateToleranceMinutes: number,
  withdrawnAfterPlan: ReadonlySet<string> = new Set(),
): DaySupervision {
  const staged = orders.flatMap((order) => {
    const stage = supervisedStageOf(order);
    return stage === null ? [] : [{ order, stage }];
  });
  return {
    flow: METHODS.map((method) => {
      const ofMethod = staged.filter(({ order }) => order.fulfillmentMethod === method);
      return {
        ...countStages(
          method,
          ofMethod.map(({ stage }) => stage),
        ),
        cancelledAfterPlan: ofMethod.filter(
          ({ order, stage }) => stage === "cancelled" && withdrawnAfterPlan.has(order.orderId),
        ).length,
      };
    }),
    late: staged.flatMap(({ order, stage }) => {
      const rule = latenessOf(stage, order.window, day, now, lateToleranceMinutes);
      return rule === null || order.window === null
        ? []
        : [{ order, window: order.window, stage, rule }];
    }),
  };
}

function countStages(
  fulfillmentMethod: FulfillmentMethod,
  stages: readonly SupervisionStage[],
): Omit<StageCounts, "cancelledAfterPlan"> {
  const count = (wanted: SupervisionStage): number =>
    stages.filter((stage) => stage === wanted).length;
  return {
    fulfillmentMethod,
    placed: count("placed"),
    inProduction: count("in_production"),
    ready: count("ready"),
    handedOver: count("handed_over"),
    cancelled: count("cancelled"),
  };
}

/**
 * **Manque signalé — décision attendue** (lot E6a) : les commandes du jour dont
 * le colisage a signalé un manque, hors annulées — une commande annulée
 * n'attend plus aucune décision.
 */
export function awaitingDecisionOf(
  orders: readonly SupervisedOrder[],
): readonly (SupervisedOrder & { readonly shortfallReportedAt: Date })[] {
  return orders.filter(
    (order): order is SupervisedOrder & { readonly shortfallReportedAt: Date } =>
      order.shortfallReportedAt !== null &&
      order.status !== "cancelled" &&
      order.status !== "no_show",
  );
}
