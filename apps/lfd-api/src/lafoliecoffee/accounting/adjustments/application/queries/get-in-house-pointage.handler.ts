import type { InHousePointageView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { OpenStopOrdersReader } from "../../../../../delivery/channels/commerce/index.js";
import { unique } from "../../../application/unique-ids.js";
import { InHouseOrdersReader } from "../../domain/ports/in-house-orders.reader.js";
import { LivePointagesReader } from "../../domain/ports/live-pointages.reader.js";
import { PayerTradeNamesReader } from "../../domain/ports/payer-trade-names.reader.js";
import { PendingProposalsReader } from "../../domain/ports/pending-proposals.reader.js";
import { InHouseMonth } from "../../domain/value-objects/in-house-month.js";
import { LiveDrafts } from "../services/live-drafts.js";
import { GetInHousePointageQuery } from "./get-in-house-pointage.query.js";
import { inHouseRestaurantsOf } from "./in-house-pointage.view.js";

/**
 * **Le pointage des restaurants d'un mois** (voir
 * `commandes-a-zero-et-offertes.md`, § 8) : par restaurant, ses
 * commandes internes servies dans le mois, chacune avec son pointage vivant,
 * ses brouillons, la proposition qui l'attend et ses écarts d'acheminement.
 * Une passe de lectures pour tout le mois ; rien de l'assiette, du lot ni des
 * suivis de facturation. N'écrit rien.
 *
 * Chaque restaurant porte le total du mois de ses commandes : HT, TVA par
 * taux, TTC, sur la valeur gardée (la dernière, réévaluée par une correction
 * du livré le cas échéant).
 *
 * @throws {InHouseMonthInvalidError} mois mal écrit.
 * @throws {InHouseOfferedValueIncoherentError} une valeur gardée qui ne se somme pas.
 */
@QueryHandler(GetInHousePointageQuery)
export class GetInHousePointageHandler implements IQueryHandler<
  GetInHousePointageQuery,
  InHousePointageView
> {
  constructor(
    private readonly inHouse: InHouseOrdersReader,
    private readonly names: PayerTradeNamesReader,
    private readonly pointages: LivePointagesReader,
    private readonly proposals: PendingProposalsReader,
    private readonly openStops: OpenStopOrdersReader,
    private readonly drafts: LiveDrafts,
  ) {}

  async execute(query: GetInHousePointageQuery): Promise<InHousePointageView> {
    const month = InHouseMonth.of(query.month);
    const orders = await this.inHouse.servedBetween(month.fromDay, month.toDay);
    if (orders.length === 0) {
      return { month: month.key, restaurants: [] };
    }
    const ids = orders.map((order) => order.orderId);
    const companies = unique(orders.flatMap((o) => [o.restaurantCompanyId, o.companyId]));
    const [names, live, pending, openStops, drafted] = await Promise.all([
      this.names.namesOf(companies),
      this.pointages.liveOf(ids),
      this.proposals.pendingAmong(ids),
      this.openStops.orderIdsServedBetween(month.fromDay, month.toDay),
      this.drafts.gesturesAmong(ids),
    ]);
    return {
      month: month.key,
      restaurants: inHouseRestaurantsOf(orders, {
        names,
        live: new Map(live.map((pointage) => [pointage.orderId, pointage])),
        pending: new Set(pending.keys()),
        openStops: new Set(openStops),
        drafted,
      }),
    };
  }
}
