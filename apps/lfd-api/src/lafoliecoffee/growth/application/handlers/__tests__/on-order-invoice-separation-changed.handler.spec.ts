import { JOURNAL_FACTS } from "@lfd/backoffice-contracts/journal-facts";

import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  OrderInvoiceSeparationChangedEvent,
  OrderInvoiceSeparationChangedPayloadError,
} from "../../../../orders/domain/events/order-invoice-separation-changed.event.js";
import { RecordingActivityRecorder } from "../../../domain/ports/__tests__/recording-activity-recorder.js";
import { OnOrderInvoiceSeparationChanged } from "../on-order-invoice-separation-changed.handler.js";
import { TableActors, TableCustomers } from "./order-fact-doubles.js";

function handler() {
  const recorder = new RecordingActivityRecorder();
  const run = new OnOrderInvoiceSeparationChanged(
    recorder,
    new TableCustomers(new Map([["user_7", "Hôtel des Alpes"]])),
    new TableActors(new Map([["fiche_1", "Marie Fournier"]])),
  );
  return { recorder, run };
}

const PAYLOAD = new OrderInvoiceSeparationChangedEvent(
  "ch_1",
  "order_9",
  "ORD-9",
  "user_7",
  "fiche_1",
  true,
  ["order_10"],
).durableFact().payload;

function delivery(payload: Readonly<Record<string, unknown>>): DurableDelivery {
  return { eventId: "evt_1", type: "order.invoice_separation_changed", payload };
}

describe("OnOrderInvoiceSeparationChanged", () => {
  it("dit qui a mis la commande à part, sous le client, dans une charge que le journal lit", async () => {
    const { recorder, run } = handler();

    await run.handle(delivery(PAYLOAD));

    const record = recorder.records[0];
    expect(record?.idempotencyKey).toBe("order.invoice_separation_changed:order_9:ch_1");
    expect(record?.subjectId).toBe("user_7");
    expect(record?.payload).toEqual({
      subjectLabel: "Hôtel des Alpes",
      orderId: "order_9",
      orderNumber: "ORD-9",
      changedBy: { id: "fiche_1", name: "Marie Fournier" },
      separate: true,
    });
    expect(
      JOURNAL_FACTS["order.invoice_separation_changed"].payload.safeParse(record?.payload).success,
    ).toBe(true);
  });

  it.each([{ separate: "oui" }, { orderId: "" }, { followingOrderIds: [42] }])(
    "une charge illisible (%j) n'écrit rien et le dit",
    async (broken) => {
      const { recorder, run } = handler();

      await expect(run.handle(delivery({ ...PAYLOAD, ...broken }))).rejects.toThrow(
        OrderInvoiceSeparationChangedPayloadError,
      );
      expect(recorder.records).toEqual([]);
    },
  );
});
