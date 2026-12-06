import type { PlannerDirectOrderView, PlannerView } from "@lfd/shop-contracts";
import { Logger } from "@nestjs/common";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { parisDay } from "../../../basket/application/services/paris-day.js";
import { IsoDate } from "../../../basket/domain/value-objects/iso-date.js";
import {
  CompanyDirectOrders,
  type CompanyDirectOrder,
} from "../../../channels/commerce/company-direct-orders.js";
import { PlannedBasketCheck } from "../../../channels/commerce/planned-basket-check.js";
import { PlannerFavoriteSkus } from "../../../channels/commerce/planner-favorite-skus.js";
import { lastPlannableDay } from "../../domain/entities/planned-column.js";
import { PlannedColumnsReader } from "../../domain/ports/planned-columns.reader.js";
import {
  checkView,
  gridItems,
  groupByDay,
  shownDays,
  visibleColumns,
} from "../services/planner-grid.js";
import { PlannerWall } from "../services/planner-wall.js";
import { GetPlannerQuery } from "./get-planner.query.js";

/** La période servie : sept jours à partir du départ (décidé par Hugo le 2026-12-06). */
export const PLANNER_PERIOD_DAYS = 7;

/**
 * **Le planificateur** : sur une période de sept jours à partir du départ —
 * passé compris, pour relire l'historique —, les colonnes de la société (le
 * site) groupées par jour, ses commandes directes en lecture seule, les
 * favoris de la société (§ 6.2), et ce que la passation dirait de chaque
 * article de la grille (§ 4 bis) — une seule question au commerce pour toute
 * la grille.
 *
 * Une panne de la lecture des commandes directes ne retient pas la page :
 * elle est journalisée, et la vue le dit (`directOrdersUnavailable`).
 */
@QueryHandler(GetPlannerQuery)
export class GetPlannerHandler implements IQueryHandler<GetPlannerQuery, PlannerView> {
  private readonly logger = new Logger(GetPlannerHandler.name);

  constructor(
    private readonly wall: PlannerWall,
    private readonly days: PlannedColumnsReader,
    private readonly favorites: PlannerFavoriteSkus,
    private readonly check: PlannedBasketCheck,
    private readonly directOrders: CompanyDirectOrders,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {PlannerProOnlyError} espace personnel.
   * @throws {PlannerMembershipLostError} la personne n'est plus membre de la société.
   * @throws {PlannerClosedError} le planificateur n'est pas ouvert à cette société.
   * @throws {InvalidOccurrenceDateError} une date de départ qui n'existe pas.
   */
  async execute(query: GetPlannerQuery): Promise<PlannerView> {
    const companyId = await this.wall.companyOf(query.actorUserId, query.companyId);
    const from = IsoDate.fromString(query.from);
    const to = from.plusDays(PLANNER_PERIOD_DAYS - 1);
    const today = parisDay(this.clock.now());
    const last = lastPlannableDay(today);
    const [stored, favorites, direct] = await Promise.all([
      this.days.window({ companyId, from, to }),
      this.favorites.skusOf(companyId),
      this.directOf(companyId, from, to),
    ]);
    const columns = visibleColumns(stored, today);
    const directDays = (direct ?? []).map((order) => order.day);
    const shown = shownDays({ from, today, last, to, columns, directDays });
    const items = gridItems(shown, columns, favorites, today);
    const checks =
      items.length === 0
        ? []
        : await this.check.check({ companyId, buyerUserId: query.actorUserId, items });
    return {
      from: from.value,
      to: to.value,
      lastPlannableDay: last.value,
      shownDays: shown,
      days: groupByDay(columns),
      favorites,
      checks: checks.map(checkView),
      directOrders: direct ?? [],
      directOrdersUnavailable: direct === null,
    };
  }

  /** Les commandes directes de la période ; `null` quand le commerce n'a pas répondu. */
  private async directOf(
    companyId: string,
    from: IsoDate,
    until: IsoDate,
  ): Promise<PlannerDirectOrderView[] | null> {
    try {
      const orders = await this.directOrders.ofPeriod({
        companyId,
        from: from.value,
        to: until.value,
      });
      return orders.map(directOrderView);
    } catch (error) {
      this.logger.error(
        `Commandes directes de la société ${companyId} illisibles du ${from.value} au ` +
          `${until.value} : le planificateur s'affiche sans elles. ${String(error)}`,
      );
      return null;
    }
  }
}

function directOrderView(order: CompanyDirectOrder): PlannerDirectOrderView {
  return {
    origin: "direct",
    id: order.id,
    orderNumber: order.orderNumber,
    day: order.serviceDay,
    routing: {
      method: order.method,
      deliveryAddress: order.deliveryAddress,
      pickupAddressId: order.pickupAddressId,
      window: order.window,
    },
    lines: order.lines,
    status: order.status,
  };
}
