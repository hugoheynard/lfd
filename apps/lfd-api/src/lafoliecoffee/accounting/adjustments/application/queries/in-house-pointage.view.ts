import type { AdjustmentDraftGesture } from "@lfd/contracts";
import type { InHouseOrderView, InHouseRestaurantView } from "@lfd/backoffice-contracts";

import type { InHouseOrder } from "../../domain/ports/in-house-orders.reader.js";
import type { LivePointage } from "../../domain/ports/live-pointages.reader.js";
import {
  inHouseOrderVatByRate,
  inHouseValueOf,
} from "../../domain/services/in-house-month-value.js";
import { inHouseGapsOf } from "../../domain/services/in-house-pointage.js";

/** Ce que la vue d'un mois lit une fois pour toutes ses commandes. */
export interface InHouseFacts {
  readonly names: ReadonlyMap<
    string,
    { readonly tradeName: string | null; readonly legalName: string }
  >;
  readonly live: ReadonlyMap<string, LivePointage>;
  readonly pending: ReadonlySet<string>;
  readonly openStops: ReadonlySet<string>;
  readonly drafted: ReadonlyMap<string, readonly AdjustmentDraftGesture[]>;
}

/**
 * **Les restaurants d'un mois, et leurs commandes** : un restaurant par
 * carte, rangés par nom ; ses commandes dans l'ordre du port (jour de
 * service, numéro). « À pointer » compte celles qui n'ont pas de pointage
 * vivant, écarts compris : l'écart se règle d'abord. Chaque carte porte le
 * total du mois (HT, TVA par taux, TTC) de ses commandes.
 *
 * Pur.
 *
 * @throws {InHouseOfferedValueIncoherentError} une valeur gardée qui ne se somme pas.
 */
export function inHouseRestaurantsOf(
  orders: readonly InHouseOrder[],
  facts: InHouseFacts,
): readonly InHouseRestaurantView[] {
  const byRestaurant = new Map<string, InHouseOrder[]>();
  for (const order of orders) {
    const list = byRestaurant.get(order.restaurantCompanyId) ?? [];
    list.push(order);
    byRestaurant.set(order.restaurantCompanyId, list);
  }
  return [...byRestaurant]
    .map(([companyId, list]) => {
      const views = list.map((order) => inHouseOrderViewOf(order, facts));
      const name = facts.names.get(companyId);
      return {
        companyId,
        legalName: name?.legalName ?? "",
        tradeName: name?.tradeName ?? null,
        toPoint: views.filter((view) => view.pointage === null).length,
        orders: views,
        monthValue: inHouseValueOf(list),
      };
    })
    .sort((a, b) => (a.tradeName ?? a.legalName).localeCompare(b.tradeName ?? b.legalName));
}

/** La forme d'un bon, à zéro, jamais tenue de retenir une facture. */
function inHouseOrderViewOf(order: InHouseOrder, facts: InHouseFacts): InHouseOrderView {
  const live = facts.live.get(order.orderId);
  const draftGestures = facts.drafted.get(order.orderId) ?? [];
  const site =
    order.companyId === order.restaurantCompanyId
      ? null
      : (facts.names.get(order.companyId) ?? null);
  return {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    companyId: order.companyId,
    site,
    servedOn: order.servedOn,
    receivedOn: order.receivedOn,
    settledOn: null,
    totalCents: 0,
    gaps: inHouseGapsOf(
      order,
      facts.openStops.has(order.orderId),
      facts.pending.has(order.orderId),
    ),
    heldForPointage: false,
    pointage:
      live === undefined
        ? null
        : {
            pointedAt: live.pointedAt.toISOString(),
            pointedByStaffId: live.pointedByStaffId,
            note: live.note,
          },
    hasDraft: draftGestures.length > 0,
    draftGestures,
    offeredValueCents: order.offeredValueCents,
    offeredVatCents: order.offeredVatCents,
    offeredVatByRate: inHouseOrderVatByRate(order),
  };
}
