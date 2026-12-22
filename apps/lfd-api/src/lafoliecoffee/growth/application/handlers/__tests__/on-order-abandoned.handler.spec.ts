import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import { OrderAbandonedEvent } from "../../../../orders/domain/events/order-abandoned.event.js";
import { RecordingActivityRecorder } from "../../../domain/ports/__tests__/recording-activity-recorder.js";
import { OnOrderAbandoned } from "../on-order-abandoned.handler.js";
import { TableCustomers } from "./order-fact-doubles.js";

function build() {
  const recorder = new RecordingActivityRecorder();
  const customers = new TableCustomers(new Map([["user_7", "Paul Martin"]]));
  return { recorder, handler: new OnOrderAbandoned(recorder, customers) };
}

function delivered(event: OrderAbandonedEvent): DurableDelivery {
  const fact = event.durableFact();
  return { eventId: "evt_1", type: fact.type, payload: fact.payload };
}

/** `order.abandoned` : le client en sujet, nommé, et ce que l'abandon a écrit. */
describe("OnOrderAbandoned", () => {
  it("inscrit l'abandon, le client nommé, une clé par commande", async () => {
    const { handler, recorder } = build();

    await handler.handle(
      delivered(new OrderAbandonedEvent("order_9", "ORD-9", "user_7", "cancelled")),
    );

    expect(recorder.records).toEqual([
      {
        type: "order.abandoned",
        subjectType: "user",
        subjectId: "user_7",
        idempotencyKey: "order.abandoned:order_9",
        payload: {
          subjectLabel: "Paul Martin",
          orderId: "order_9",
          orderNumber: "ORD-9",
          outcome: "cancelled",
        },
      },
    ]);
  });

  it("n'invente pas de nom quand l'annuaire ne connaît pas le client", async () => {
    const { handler, recorder } = build();

    await handler.handle(
      delivered(new OrderAbandonedEvent("order_9", "ORD-9", "user_inconnu", "failed")),
    );

    expect(recorder.records[0]?.payload).toEqual({
      orderId: "order_9",
      orderNumber: "ORD-9",
      outcome: "failed",
    });
  });

  it("un message rejoué porte la même clé : une seule trace d'abandon", async () => {
    const { handler, recorder } = build();
    const delivery = delivered(new OrderAbandonedEvent("order_9", "ORD-9", "user_7", "failed"));

    await handler.handle(delivery);
    await handler.handle(delivery);

    expect(new Set(recorder.records.map((r) => r.idempotencyKey))).toEqual(
      new Set(["order.abandoned:order_9"]),
    );
  });
});
