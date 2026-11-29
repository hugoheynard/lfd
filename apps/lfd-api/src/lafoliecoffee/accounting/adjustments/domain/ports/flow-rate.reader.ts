import type { DayWindow } from "../services/flow-rate-period.js";
import type { FlowCell, FlowCounts } from "../services/flow-rate-tally.js";

/** Un geste tracé, ou un motif : combien de lignes de trace, sur combien de commandes. */
export interface FlowGestureCount {
  readonly code: string;
  readonly gestures: number;
  readonly orders: number;
}

/** Le détail des rattrapages d'une fenêtre, par geste et par motif. */
export interface FlowGestureCounts {
  readonly byGesture: readonly FlowGestureCount[];
  readonly byReason: readonly FlowGestureCount[];
}

/** Les comptes d'une semaine, rendue par son lundi. */
export interface FlowWeekCounts extends FlowCounts {
  readonly weekStart: string;
}

/**
 * Port de **lecture** du taux de commandes sans rattrapage
 * (`plan-pointage-avant-facture.md`, § 23). Son adaptateur COMPTE en base —
 * jamais une commande chargée : la base de production est facturée à
 * l'opération.
 *
 * « Servie » : le jour demandé tombe dans la fenêtre, ni brouillon ni
 * annulée. La fenêtre arrive déjà bornée au jour de mesure et à aujourd'hui
 * (`measuredPeriodOf`, `curveWeeksOf`). `openStopOrderIds` : les commandes que
 * la livraison dit à l'arrêt ouvert (`OpenStopOrdersReader`) ; l'une d'elles
 * non rattrapée est en souffrance, remise ou non, et compte une seule fois.
 * Une commande `no_show` (« le client n'est pas venu », déclaré au comptoir)
 * n'est jamais en souffrance : elle est passée par le flux.
 */
export abstract class FlowRateReader {
  /** L'instant depuis lequel les rattrapages sont tracés ; `null` si sa ligne manque. */
  abstract measuredFrom(): Promise<Date | null>;

  /** Les comptes de la fenêtre, par mode d'acheminement croisé avec le règlement. */
  abstract cellsBetween(
    window: DayWindow,
    openStopOrderIds: readonly string[],
  ): Promise<readonly FlowCell[]>;

  /** Les gestes tracés sur les commandes servies de la fenêtre, quelle que soit leur date. */
  abstract gesturesBetween(window: DayWindow): Promise<FlowGestureCounts>;

  /** Les comptes de la fenêtre, par semaine (du lundi, Paris) ; une semaine sans commande est absente. */
  abstract weeksBetween(
    window: DayWindow,
    openStopOrderIds: readonly string[],
  ): Promise<readonly FlowWeekCounts[]>;
}
