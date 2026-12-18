import { JourneyFactPayloadError } from "../../errors/journey-fact-payload.error.js";
import { CompanyStepReachedEvent } from "../company-step-reached.event.js";
import { SupportHandledEvent } from "../support-handled.event.js";
import { SupportRequestedEvent } from "../support-requested.event.js";

/** L'instant n'est comparé à aucune horloge : il fait l'aller-retour de la charge. */
const AT = new Date("2026-06-01T08:00:00.000Z");

describe("CompanyStepReachedEvent — fait durable", () => {
  const event = new CompanyStepReachedEvent("c1", "Le Pain Quotidien", "vat");

  it("se décrit avec une clé par société et étape, et se relit à l'identique", () => {
    const fact = event.durableFact();
    expect(fact.type).toBe("company.step_reached");
    expect(fact.key).toBe("company.step_reached:c1:vat");
    expect(CompanyStepReachedEvent.fromPayload(fact.payload)).toEqual(event);
  });

  it.each([
    ["une étape hors registre", { step: "siret" }],
    ["une société absente", { companyId: "" }],
    ["un nom qui n'est pas un texte", { companyName: 42 }],
  ])("refuse %s", (_case, override) => {
    expect(() =>
      CompanyStepReachedEvent.fromPayload({ ...event.durableFact().payload, ...override }),
    ).toThrow(JourneyFactPayloadError);
  });
});

describe("SupportRequestedEvent — fait durable", () => {
  const event = new SupportRequestedEvent("sr_1", null, "u1", null, "email", AT);

  it("une clé par demande ; société et libellé absents font l'aller-retour", () => {
    const fact = event.durableFact();
    expect(fact.key).toBe("support.requested:sr_1");
    expect(SupportRequestedEvent.fromPayload(fact.payload)).toEqual(event);
  });

  it.each([
    ["un instant illisible", { requestedAt: "hier" }],
    ["un canal absent", { channel: undefined }],
    ["une société qui n'est ni un texte ni null", { companyId: 7 }],
    ["un libellé omis plutôt que null", { subjectLabel: undefined }],
  ])("refuse %s", (_case, override) => {
    expect(() =>
      SupportRequestedEvent.fromPayload({ ...event.durableFact().payload, ...override }),
    ).toThrow(JourneyFactPayloadError);
  });
});

describe("SupportHandledEvent — fait durable", () => {
  const event = new SupportHandledEvent("sr_1", "c1", "u1", "Le Pain Quotidien", AT);

  it("une clé par demande, et se relit à l'identique", () => {
    const fact = event.durableFact();
    expect(fact.key).toBe("support.handled:sr_1");
    expect(SupportHandledEvent.fromPayload(fact.payload)).toEqual(event);
  });

  it.each([
    ["une demande absente", { supportRequestId: "" }],
    ["un auteur absent", { requestedByUserId: null }],
    ["un instant absent", { handledAt: null }],
  ])("refuse %s", (_case, override) => {
    expect(() =>
      SupportHandledEvent.fromPayload({ ...event.durableFact().payload, ...override }),
    ).toThrow(JourneyFactPayloadError);
  });
});
