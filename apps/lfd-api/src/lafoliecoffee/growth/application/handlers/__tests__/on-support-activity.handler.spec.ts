import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import type { DurableEvent } from "../../../../../platform/outbox/durable-event.js";
import { SupportHandledEvent } from "../../../../account/domain/events/support-handled.event.js";
import { SupportRequestedEvent } from "../../../../account/domain/events/support-requested.event.js";
import { RecordingActivityRecorder } from "../../../domain/ports/__tests__/recording-activity-recorder.js";
import { OnSupportHandled } from "../on-support-handled.handler.js";
import { OnSupportRequested } from "../on-support-requested.handler.js";

/**
 * Les demandes de contact au journal : le sujet suit la demande (la société,
 * sinon la personne), et il y est nommé comme l'émetteur l'a lu au moment du
 * geste — sans libellé plutôt qu'avec une adresse quand la personne n'a pas de
 * nom (lot B du plan des phrases, 2026-09-19).
 *
 * L'instant n'est comparé à aucune horloge : il traverse la charge tel quel.
 */
const AT = new Date("2026-06-01T08:00:00.000Z");

function delivered(event: DurableEvent): DurableDelivery {
  const fact = event.durableFact();
  return { eventId: "evt_1", type: fact.type, payload: fact.payload };
}

describe("OnSupportRequested / OnSupportHandled", () => {
  it("nomme la société sujet de la demande, au dépôt comme à la clôture", async () => {
    const recorder = new RecordingActivityRecorder();
    await new OnSupportRequested(recorder).handle(
      delivered(new SupportRequestedEvent("sr_1", "c1", "u1", "Le Pain Quotidien", "email", AT)),
    );
    await new OnSupportHandled(recorder).handle(
      delivered(new SupportHandledEvent("sr_1", "c1", "u1", "Le Pain Quotidien", AT)),
    );

    expect(recorder.records.map((record) => [record.subjectType, record.payload])).toEqual([
      [
        "company",
        { subjectLabel: "Le Pain Quotidien", supportRequestId: "sr_1", channel: "email" },
      ],
      ["company", { subjectLabel: "Le Pain Quotidien", supportRequestId: "sr_1" }],
    ]);
    expect(recorder.records.map((record) => record.occurredAt)).toEqual([AT, AT]);
  });

  it("une personne sans nom : la demande part sans libellé, jamais avec une adresse", async () => {
    const recorder = new RecordingActivityRecorder();
    await new OnSupportRequested(recorder).handle(
      delivered(new SupportRequestedEvent("sr_2", null, "u9", null, "phone", AT)),
    );

    expect(recorder.records[0]).toMatchObject({
      subjectType: "user",
      subjectId: "u9",
      payload: { supportRequestId: "sr_2", channel: "phone" },
    });
    expect(recorder.records[0]?.payload).not.toHaveProperty("subjectLabel");
  });

  it("un message rejoué porte la même clé : ni dépôt ni clôture comptés deux fois", async () => {
    const recorder = new RecordingActivityRecorder();
    const requested = delivered(new SupportRequestedEvent("sr_3", "c1", "u1", null, "email", AT));
    const handled = delivered(new SupportHandledEvent("sr_3", "c1", "u1", null, AT));

    await new OnSupportRequested(recorder).handle(requested);
    await new OnSupportRequested(recorder).handle(requested);
    await new OnSupportHandled(recorder).handle(handled);
    await new OnSupportHandled(recorder).handle(handled);

    expect(new Set(recorder.records.map((r) => r.idempotencyKey))).toEqual(
      new Set(["support.requested:sr_3", "support.handled:sr_3"]),
    );
  });
});
