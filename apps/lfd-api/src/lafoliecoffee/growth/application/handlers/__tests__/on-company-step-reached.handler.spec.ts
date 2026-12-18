import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import { CompanyStepReachedEvent } from "../../../../account/domain/events/company-step-reached.event.js";
import { RecordingActivityRecorder } from "../../../domain/ports/__tests__/recording-activity-recorder.js";
import { OnCompanyStepReached } from "../on-company-step-reached.handler.js";

function delivered(event: CompanyStepReachedEvent): DurableDelivery {
  const fact = event.durableFact();
  return { eventId: "evt_1", type: fact.type, payload: fact.payload };
}

describe("OnCompanyStepReached", () => {
  it("journalise company.step_reached avec une clé PAR (société, étape)", async () => {
    const recorder = new RecordingActivityRecorder();
    await new OnCompanyStepReached(recorder).handle(
      delivered(new CompanyStepReachedEvent("company_2", "Le Pain Quotidien", "kbis")),
    );

    expect(recorder.records[0]).toEqual({
      type: "company.step_reached",
      subjectType: "company",
      subjectId: "company_2",
      idempotencyKey: "company.step_reached:kbis:company_2",
      payload: { subjectLabel: "Le Pain Quotidien", step: "kbis" },
    });
  });

  it("distingue deux étapes de la même société par la clé", async () => {
    const recorder = new RecordingActivityRecorder();
    const handler = new OnCompanyStepReached(recorder);
    await handler.handle(
      delivered(new CompanyStepReachedEvent("company_2", "Le Pain Quotidien", "vat")),
    );
    await handler.handle(
      delivered(new CompanyStepReachedEvent("company_2", "Le Pain Quotidien", "billing")),
    );

    expect(recorder.records.map((r) => r.idempotencyKey)).toEqual([
      "company.step_reached:vat:company_2",
      "company.step_reached:billing:company_2",
    ]);
  });

  it("un message rejoué porte la même clé : l'étape ne compte qu'une fois", async () => {
    const recorder = new RecordingActivityRecorder();
    const handler = new OnCompanyStepReached(recorder);
    const delivery = delivered(
      new CompanyStepReachedEvent("company_2", "Le Pain Quotidien", "vat"),
    );

    await handler.handle(delivery);
    await handler.handle(delivery);

    expect(new Set(recorder.records.map((r) => r.idempotencyKey))).toEqual(
      new Set(["company.step_reached:vat:company_2"]),
    );
  });
});
