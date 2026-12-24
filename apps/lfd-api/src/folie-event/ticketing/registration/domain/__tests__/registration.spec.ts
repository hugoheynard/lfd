import { NO_TERMS_OF_USE } from "../../../terms/domain/accepted-terms.js";
import { Registrant } from "../registrant.js";
import { InvalidRegistrationError } from "../registration-errors.js";
import { Registration } from "../registration.js";

const AT = new Date("2026-03-01T10:00:00.000Z");

function registered(requestId = "req-1"): Registration {
  return Registration.register({
    id: "r1",
    requestId,
    requestFingerprint: "fp-1",
    registrant: Registrant.of({ email: "Ana@Example.fr", name: "Ana", language: "fr" }),
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    at: AT,
    terms: NO_TERMS_OF_USE,
  });
}

describe("Registration — une inscription", () => {
  it("naît sans rappel, avec l'adresse rangée", () => {
    expect(registered().snapshot()).toMatchObject({
      email: "ana@example.fr",
      registeredAt: AT,
      remindedAt: null,
    });
  });

  it("reconnaît la même demande à son empreinte, pas une autre", () => {
    expect(registered().isSameRequest("fp-1")).toBe(true);
    expect(registered().isSameRequest("fp-2")).toBe(false);
  });

  it("refuse une demande sans identifiant lisible", () => {
    expect(() => registered("  ")).toThrow(InvalidRegistrationError);
    expect(() => registered("x".repeat(101))).toThrow(InvalidRegistrationError);
  });

  it("se rappelle une fois : le second rappel ne change rien", () => {
    const registration = registered();
    const later = new Date(AT.getTime() + 60_000);
    expect(registration.remind(AT)).toBe(true);
    expect(registration.remind(later)).toBe(false);
    expect(registration.snapshot().remindedAt).toEqual(AT);
  });
});
