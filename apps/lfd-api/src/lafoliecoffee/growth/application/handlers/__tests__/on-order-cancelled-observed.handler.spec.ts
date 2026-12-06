import { JOURNAL_FACTS } from "@lfd/backoffice-contracts/journal-facts";

import { OrderCancelledEvent } from "../../../../orders/cancellation/domain/events/order-cancelled.event.js";
import { RecordingActivityRecorder } from "../../../domain/ports/__tests__/recording-activity-recorder.js";
import { OnOrderCancelled } from "../on-order-cancelled.handler.js";
import { TableActors, TableCustomers } from "./order-fact-doubles.js";

/**
 * Le journal de la croissance dit la cause d'une annulation constatée
 * (`le-pointage-et-les-rattrapages.md`) ; la charge d'une autre
 * annulation garde sa forme, sans la clé.
 */

function handler() {
  const recorder = new RecordingActivityRecorder();
  const run = new OnOrderCancelled(
    recorder,
    new TableCustomers(new Map([["user_7", "Paul Martin"]])),
    new TableActors(new Map([["fiche_1", "Marie Fournier"]])),
  );
  return { recorder, run };
}

function payloadOf(recorder: RecordingActivityRecorder): Record<string, unknown> {
  return { ...(recorder.records[0]?.payload ?? {}) };
}

function event(observedCause: "customer_absent" | null): OrderCancelledEvent {
  return new OrderCancelledEvent(
    "order_9",
    "ORD-9",
    "user_7",
    "fiche_1",
    "Le client n'est pas venu",
    "due",
    null,
    null,
    "staff",
    null,
    null,
    null,
    null,
    true,
    "ready",
    observedCause,
    false,
  );
}

describe("OnOrderCancelled — l'annulation constatée", () => {
  it("la charge dit la cause, et le contrat du journal l'admet", async () => {
    const { recorder, run } = handler();

    await run.handle({
      eventId: "evt_1",
      type: "order.cancelled",
      payload: event("customer_absent").durableFact().payload,
    });

    const payload = payloadOf(recorder);
    expect(payload).toMatchObject({ observedCause: "customer_absent", stageApplied: "ready" });
    expect(JOURNAL_FACTS["order.cancelled"].payload.safeParse(payload).success).toBe(true);
  });

  it("une annulation ordinaire n'a pas la clé", async () => {
    const { recorder, run } = handler();

    await run.handle({
      eventId: "evt_1",
      type: "order.cancelled",
      payload: event(null).durableFact().payload,
    });

    expect(payloadOf(recorder)).not.toHaveProperty("observedCause");
  });

  it("le contrat refuse une cause hors liste", () => {
    const { success } = JOURNAL_FACTS["order.cancelled"].payload.safeParse({
      ...payloadSample(),
      observedCause: "lost",
    });
    expect(success).toBe(false);
  });
});

function payloadSample(): Record<string, unknown> {
  return {
    subjectLabel: "Paul Martin",
    orderId: "order_9",
    orderNumber: "ORD-9",
    cancelledBy: { id: "fiche_1", name: "Marie Fournier" },
    reason: "Le client n'est pas venu",
    regime: "due",
    voucher: null,
  };
}
