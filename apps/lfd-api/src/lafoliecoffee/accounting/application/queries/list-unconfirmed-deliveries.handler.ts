import type { UnconfirmedDeliveriesView } from "@lfd/contracts";
import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { OrdersOnRoundReader } from "../../../../delivery/channels/commerce/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PendingProposalsReader } from "../../adjustments/domain/ports/pending-proposals.reader.js";
import { UnconfirmedDeliveriesReader } from "../../domain/ports/unconfirmed-deliveries.reader.js";
import { unconfirmedDeliveryView } from "../unconfirmed-delivery-view.js";
import { ListUnconfirmedDeliveriesQuery } from "./list-unconfirmed-deliveries.query.js";

/**
 * **Les bons à constater** (plan
 * `documentation/comptabilite/facturation/plan-zero-faille.md`, §12, lot ZL).
 *
 * Depuis que la facture ne prend que les bons LIVRÉS, un bon dont personne
 * n'a constaté la remise n'est facturé nulle part ; sans cette liste, il
 * disparaîtrait en silence. « Passé » se juge au jour de Paris : le bon du
 * jour n'y entre que le lendemain.
 *
 * Chaque livraison dit si elle a déjà été sur une tournée (la livraison le
 * sait) : sinon, son retrait s'enregistre depuis sa ligne. Chaque ligne dit
 * aussi si un rattrapage proposé l'attend : l'écran le montre sans qu'on
 * recharge la page, et n'offre pas d'en proposer un second.
 */
@QueryHandler(ListUnconfirmedDeliveriesQuery)
export class ListUnconfirmedDeliveriesHandler implements IQueryHandler<
  ListUnconfirmedDeliveriesQuery,
  UnconfirmedDeliveriesView
> {
  constructor(
    private readonly reader: UnconfirmedDeliveriesReader,
    private readonly clock: Clock,
    private readonly rounds: OrdersOnRoundReader,
    private readonly proposals: PendingProposalsReader,
  ) {}

  async execute(): Promise<UnconfirmedDeliveriesView> {
    const today = instantToLocal(this.clock.now()).day;
    const orders = await this.reader.servedBefore(today);
    const onRound = await this.rounds.everOnRound(
      orders
        .filter((order) => order.fulfillmentMethod === "delivery")
        .map((order) => order.orderId),
    );
    const pending = await this.proposals.pendingAmong(orders.map((order) => order.orderId));
    return {
      before: today,
      orders: orders.map((order) =>
        unconfirmedDeliveryView(order, {
          everOnRound: onRound.has(order.orderId),
          proposedAt: pending.get(order.orderId) ?? null,
        }),
      ),
    };
  }
}
