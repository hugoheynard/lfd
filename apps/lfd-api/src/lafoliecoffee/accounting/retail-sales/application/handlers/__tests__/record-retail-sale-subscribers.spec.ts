import { CommandBus } from "@nestjs/cqrs";
import { Test } from "@nestjs/testing";

import type { DurableFact } from "../../../../../../platform/outbox/durable-event.js";
import { OrderBillingSettledFact } from "../../../../../orders/domain/events/order-billing-settled.fact.js";
import { OrderPaidFact } from "../../../../../orders/domain/events/order-paid.fact.js";
import {
  ORDER_REFUND_REVERSED,
  OrderRefundFailedFact,
} from "../../../../../orders/domain/events/order-refund-failed.fact.js";
import { OrderRefundSucceededFact } from "../../../../../orders/domain/events/order-refund-succeeded.fact.js";
import { RecordRetailSaleCommand } from "../../commands/record-retail-sale.command.js";
import { RecordRetailSaleOnBillingSettled } from "../record-retail-sale-on-billing-settled.handler.js";
import { RecordRetailSaleOnPaid } from "../record-retail-sale-on-paid.handler.js";
import { RecordRetailSaleOnRefundReversed } from "../record-retail-sale-on-refund-reversed.handler.js";
import { RecordRetailSaleOnRefundSucceeded } from "../record-retail-sale-on-refund-succeeded.handler.js";

/** Les quatre réveils lisent la commande de leur fait, et lancent le même passage. */
const CASES = [
  [RecordRetailSaleOnPaid, new OrderPaidFact("o_1").durableFact()],
  [
    RecordRetailSaleOnBillingSettled,
    new OrderBillingSettledFact("w_1", "o_1", "closed", 1_000, "2030-01-10").durableFact(),
  ],
  [RecordRetailSaleOnRefundSucceeded, new OrderRefundSucceededFact("o_1", "r_1").durableFact()],
  [
    RecordRetailSaleOnRefundReversed,
    new OrderRefundFailedFact(ORDER_REFUND_REVERSED, "o_1", "r_1", "re_1").durableFact(),
  ],
] as const;

describe("les réveils de la vente", () => {
  it.each(CASES)("%p relit la commande du fait", async (Subscriber, fact: DurableFact) => {
    const sent: unknown[] = [];
    const module = await Test.createTestingModule({
      providers: [
        Subscriber,
        {
          provide: CommandBus,
          useValue: { execute: (command: unknown) => Promise.resolve(sent.push(command)) },
        },
      ],
    }).compile();
    await module
      .get<RecordRetailSaleOnPaid>(Subscriber)
      .handle({ eventId: "e_1", type: fact.type, payload: fact.payload });
    expect(sent).toEqual([new RecordRetailSaleCommand("o_1")]);
  });
});
