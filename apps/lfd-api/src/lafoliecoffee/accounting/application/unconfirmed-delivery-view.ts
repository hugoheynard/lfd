import type { UnconfirmedDeliveryView } from "@lfd/backoffice-contracts";

import type { UnconfirmedDelivery } from "../domain/ports/unconfirmed-deliveries.reader.js";

/** Le bon à constater tel que l'écran le lit — sans la passation ni le payeur figé, qui ne servent qu'au tri. */
/** Ce que d'autres que le commerce disent de la ligne. */
export interface UnconfirmedDeliveryStanding {
  /** La livraison a eu au moins un arrêt sur une tournée partie : elle se rattrape par cet arrêt. */
  readonly everOnRound: boolean;
  /** L'instant d'un rattrapage proposé qui attend sa validation ; `null` : aucun. */
  readonly proposedAt: Date | null;
}

export function unconfirmedDeliveryView(
  order: UnconfirmedDelivery,
  standing: UnconfirmedDeliveryStanding,
): UnconfirmedDeliveryView {
  return {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    companyId: order.companyId,
    companyName: order.companyName,
    companyTradeName: order.companyTradeName,
    serviceDay: order.serviceDay,
    fulfillmentMethod: order.fulfillmentMethod,
    everOnRound: standing.everOnRound,
    proposalPendingSince: standing.proposedAt?.toISOString() ?? null,
    totalHtCents: order.totalHtCents,
    awaitingRemainder: order.awaitingRemainder,
    remainderPlannedOn: order.remainderPlannedOn,
  };
}
