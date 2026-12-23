import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../../platform/outbox/durable-handler.js";
import {
  ORDER_REFUND_REVERSED,
  OrderRefundFailedFact,
} from "../../../../orders/domain/events/order-refund-failed.fact.js";
import { RecordRetailSaleCommand } from "../commands/record-retail-sale.command.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_RETAIL_SALE_ON_REFUND_REVERSED =
  "accounting.record-retail-sale.on-refund-reversed";

/** Un remboursement réussi a échoué ensuite : la vente reprend son montant, ou s'enregistre si lui seul l'en empêchait. */
@Injectable()
@DurableHandler({ type: ORDER_REFUND_REVERSED, subscriber: RECORD_RETAIL_SALE_ON_REFUND_REVERSED })
export class RecordRetailSaleOnRefundReversed implements DurableSubscriber {
  constructor(private readonly commands: CommandBus) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    await this.commands.execute(
      new RecordRetailSaleCommand(
        OrderRefundFailedFact.fromPayload(ORDER_REFUND_REVERSED, delivery.payload).orderId,
      ),
    );
  }
}
