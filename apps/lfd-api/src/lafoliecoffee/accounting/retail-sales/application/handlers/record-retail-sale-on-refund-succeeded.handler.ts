import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../../platform/outbox/durable-handler.js";
import {
  ORDER_REFUND_SUCCEEDED,
  OrderRefundSucceededFact,
} from "../../../../orders/domain/events/order-refund-succeeded.fact.js";
import { RecordRetailSaleCommand } from "../commands/record-retail-sale.command.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_RETAIL_SALE_ON_REFUND_SUCCEEDED =
  "accounting.record-retail-sale.on-refund-succeeded";

/** Un remboursement a réussi : la vente le suit, ou s'enregistre si elle l'attendait. */
@Injectable()
@DurableHandler({
  type: ORDER_REFUND_SUCCEEDED,
  subscriber: RECORD_RETAIL_SALE_ON_REFUND_SUCCEEDED,
})
export class RecordRetailSaleOnRefundSucceeded implements DurableSubscriber {
  constructor(private readonly commands: CommandBus) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    await this.commands.execute(
      new RecordRetailSaleCommand(OrderRefundSucceededFact.fromPayload(delivery.payload).orderId),
    );
  }
}
