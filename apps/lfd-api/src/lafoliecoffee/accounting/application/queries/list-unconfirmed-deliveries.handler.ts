import type { UnconfirmedDeliveriesView } from "@lfd/backoffice-contracts";
import { addDays, instantToLocal } from "@lfd/contracts";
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
 * disparaîtrait en silence. La liste prend les bons jusqu'à aujourd'hui
 * inclus, au jour de Paris : ceux du jour à acheminer y sont aussi.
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
    // Les commandes du jour comprises (décidé par Hugo le 2026-11-30) : la
    // comptabilité voit aussi ce qui est à acheminer aujourd'hui.
    const tomorrow = addDays(instantToLocal(this.clock.now()).day, 1);
    const orders = await this.reader.servedBefore(tomorrow);
    const onRound = await this.rounds.everOnRound(
      orders
        .filter((order) => order.fulfillmentMethod === "delivery")
        .map((order) => order.orderId),
    );
    const pending = await this.proposals.pendingAmong(orders.map((order) => order.orderId));
    return {
      before: tomorrow,
      orders: orders.map((order) =>
        unconfirmedDeliveryView(order, {
          everOnRound: onRound.has(order.orderId),
          proposedAt: pending.get(order.orderId) ?? null,
        }),
      ),
    };
  }
}
