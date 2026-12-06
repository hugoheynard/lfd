import { JOURNAL_FACTS } from "@lfd/backoffice-contracts/journal-facts";

import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  OrderExternalNumberCorrectedEvent,
  OrderExternalNumberCorrectedPayloadError,
} from "../../../../orders/domain/events/order-external-number-corrected.event.js";
import { RecordingActivityRecorder } from "../../../domain/ports/__tests__/recording-activity-recorder.js";
import { OnOrderExternalNumberCorrected } from "../on-order-external-number-corrected.handler.js";
import { TableActors, TableCustomers } from "./order-fact-doubles.js";

/**
 * `order.external_number_corrected` au journal (§ 3, § 3). La charge écrite
 * est passée au catalogue des faits : une clé que le contrat refuse serait
 * une ligne illisible pour le back-office.
 */
function handler() {
  const recorder = new RecordingActivityRecorder();
  const run = new OnOrderExternalNumberCorrected(
    recorder,
    new TableCustomers(
      new Map([
        ["user_7", "Paul Martin"],
        ["user_8", "Jeanne Roux"],
      ]),
    ),
    new TableActors(new Map([["fiche_1", "Marie Fournier"]])),
  );
  return { recorder, run };
}

function event(
  author: OrderExternalNumberCorrectedEvent["author"],
  correctionId = "xn_1",
): OrderExternalNumberCorrectedEvent {
  return new OrderExternalNumberCorrectedEvent(
    correctionId,
    "order_9",
    "ORD-9",
    "user_7",
    author,
    null,
    "PO-2026-0778",
  );
}

function delivery(payload: Readonly<Record<string, unknown>>): DurableDelivery {
  return { eventId: "evt_1", type: "order.external_number_corrected", payload };
}

const FACT = JOURNAL_FACTS["order.external_number_corrected"].payload;

describe("OnOrderExternalNumberCorrected", () => {
  it("par l'équipe : cite la fiche qui a corrigé, l'avant et l'après, sous le client", async () => {
    const { recorder, run } = handler();

    await run.handle(
      delivery(event({ kind: "staff", staffUserId: "fiche_1" }).durableFact().payload),
    );

    const record = recorder.records[0];
    expect(record?.idempotencyKey).toBe("order.external_number_corrected:order_9:xn_1");
    expect(record?.subjectId).toBe("user_7");
    expect(record?.payload).toEqual({
      subjectLabel: "Paul Martin",
      orderId: "order_9",
      orderNumber: "ORD-9",
      correctedBy: { id: "fiche_1", name: "Marie Fournier" },
      before: null,
      after: "PO-2026-0778",
    });
    expect(FACT.safeParse(record?.payload).success).toBe(true);
  });

  it("par le client : `correctedBy` nul, le client nommé à part", async () => {
    const { recorder, run } = handler();

    await run.handle(delivery(event({ kind: "customer", userId: "user_8" }).durableFact().payload));

    expect(recorder.records[0]?.payload).toMatchObject({
      correctedBy: null,
      correctedByCustomer: { id: "user_8", name: "Jeanne Roux" },
    });
    expect(FACT.safeParse(recorder.records[0]?.payload).success).toBe(true);
  });

  it("un client que l'annuaire ne nomme pas se cite par son id", async () => {
    const { recorder, run } = handler();

    await run.handle(delivery(event({ kind: "customer", userId: "user_x" }).durableFact().payload));

    expect(recorder.records[0]?.payload).toMatchObject({ correctedByCustomer: "user_x" });
    expect(FACT.safeParse(recorder.records[0]?.payload).success).toBe(true);
  });

  it("deux corrections de la même commande, deux témoins", async () => {
    const { recorder, run } = handler();
    const staff = { kind: "staff", staffUserId: "fiche_1" } as const;

    await run.handle(delivery(event(staff).durableFact().payload));
    await run.handle(delivery(event(staff, "xn_2").durableFact().payload));

    expect(recorder.records).toHaveLength(2);
  });

  it("une charge illisible n'écrit rien et le dit", async () => {
    const { recorder, run } = handler();
    const payload = event({ kind: "staff", staffUserId: "fiche_1" }).durableFact().payload;

    await expect(run.handle(delivery({ ...payload, author: { kind: "robot" } }))).rejects.toThrow(
      OrderExternalNumberCorrectedPayloadError,
    );
    await expect(run.handle(delivery({ ...payload, after: "" }))).rejects.toThrow(
      OrderExternalNumberCorrectedPayloadError,
    );
    expect(recorder.records).toEqual([]);
  });
});
