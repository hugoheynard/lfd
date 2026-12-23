import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../../platform/outbox/durable-handler.js";
import {
  ORDER_BILLING_SETTLED,
  OrderBillingSettledFact,
} from "../../../../orders/domain/events/order-billing-settled.fact.js";
import { RecordRetailSaleCommand } from "../commands/record-retail-sale.command.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_RETAIL_SALE_ON_BILLING_SETTLED =
  "accounting.record-retail-sale.on-billing-settled";

/** Le solde est posé ou corrigé : la vente s'enregistre si la commande est payée. */
@Injectable()
@DurableHandler({ type: ORDER_BILLING_SETTLED, subscriber: RECORD_RETAIL_SALE_ON_BILLING_SETTLED })
export class RecordRetailSaleOnBillingSettled implements DurableSubscriber {
  constructor(private readonly commands: CommandBus) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    await this.commands.execute(
      new RecordRetailSaleCommand(OrderBillingSettledFact.orderIdOf(delivery.payload)),
    );
  }
}
