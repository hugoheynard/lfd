import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../../platform/outbox/durable-handler.js";
import { ORDER_PAID, OrderPaidFact } from "../../../../orders/domain/events/order-paid.fact.js";
import { RecordRetailSaleCommand } from "../commands/record-retail-sale.command.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_RETAIL_SALE_ON_PAID = "accounting.record-retail-sale.on-paid";

/** La commande est encaissée : sa vente s'enregistre si elle est déjà soldée. */
@Injectable()
@DurableHandler({ type: ORDER_PAID, subscriber: RECORD_RETAIL_SALE_ON_PAID })
export class RecordRetailSaleOnPaid implements DurableSubscriber {
  constructor(private readonly commands: CommandBus) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    await this.commands.execute(
      new RecordRetailSaleCommand(OrderPaidFact.fromPayload(delivery.payload).orderId),
    );
  }
}
