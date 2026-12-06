import { instantToLocal } from "@lfd/contracts";
import { FLOW_RATE_WEEKS, type FlowRateView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { OpenStopOrdersReader } from "../../../../../delivery/channels/commerce/index.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { FlowRateMeasureMissingError } from "../../domain/errors/flow-rate-errors.js";
import { FlowRateReader, type FlowGestureCounts } from "../../domain/ports/flow-rate.reader.js";
import {
  curveWeeksOf,
  isEmptyWindow,
  measuredPeriodOf,
  spanOf,
  type DayWindow,
} from "../../domain/services/flow-rate-period.js";
import { flowRateViewOf } from "./flow-rate.view.js";
import { GetFlowRateQuery } from "./get-flow-rate.query.js";

const NO_GESTURES: FlowGestureCounts = { byGesture: [], byReason: [] };

/**
 * **Le taux de commandes sans rattrapage**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : sur les commandes servies d'une période, la part allée au
 * bout sans aucun rattrapage, avec ses comptes, son détail et la courbe des
 * douze dernières semaines.
 *
 * La période est bornée au jour de mesure (la ligne posée par migration) et
 * à aujourd'hui (Paris). Les commandes à l'arrêt ouvert sont demandées UNE
 * fois à la livraison, sur la fenêtre qui couvre la période et la courbe ;
 * le commerce compte ensuite en base, et une commande non remise ET à
 * l'arrêt ouvert ne compte qu'une fois. Lectures séquentielles : sous une
 * unité de travail, deux lectures partageraient le client.
 *
 * Elle n'écrit rien.
 *
 * @throws {FlowRateMeasureMissingError} la ligne du jour de mesure manque.
 */
@QueryHandler(GetFlowRateQuery)
export class GetFlowRateHandler implements IQueryHandler<GetFlowRateQuery, FlowRateView> {
  constructor(
    private readonly reader: FlowRateReader,
    private readonly openStops: OpenStopOrdersReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetFlowRateQuery): Promise<FlowRateView> {
    const today = instantToLocal(this.clock.now()).day;
    const measuredFrom = await this.reader.measuredFrom();
    if (measuredFrom === null) {
      throw new FlowRateMeasureMissingError();
    }
    const measureDay = instantToLocal(measuredFrom).day;
    const asked = { from: query.from, to: query.to };
    const period = measuredPeriodOf(asked, measureDay, today);
    const weeks = curveWeeksOf(today, measureDay, FLOW_RATE_WEEKS);
    const counted = period.measured && !isEmptyWindow(period.window) ? period.window : null;
    const curve = spanOf(weeks.map((week) => week.window));
    const openStopOrderIds = await this.openStopOrdersOver(spanOf([counted, curve]));
    return flowRateViewOf({
      asked,
      measureDay,
      period,
      cells: counted === null ? [] : await this.reader.cellsBetween(counted, openStopOrderIds),
      gestures: counted === null ? NO_GESTURES : await this.reader.gesturesBetween(counted),
      weeks,
      weekly: curve === null ? [] : await this.reader.weeksBetween(curve, openStopOrderIds),
    });
  }

  private async openStopOrdersOver(span: DayWindow | null): Promise<readonly string[]> {
    return span === null ? [] : this.openStops.orderIdsServedBetween(span.from, span.to);
  }
}
