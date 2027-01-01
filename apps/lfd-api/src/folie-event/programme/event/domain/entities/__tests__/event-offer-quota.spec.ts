import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import { InvalidOfferQuotaError } from "../../value-objects/offer-quota.js";
import { EventNotEditableError } from "../../errors/event-errors.js";
import type { EventStatus } from "../event-lifecycle.js";
import { Event } from "../event.js";
import { DEFAULT_PAYMENT } from "../event-payment.js";

const SEEN = 4;

function event(status: EventStatus, offerQuota: number | null = null): Event {
  return Event.rehydrate({
    id: "e1",
    number: "EV-2026-0042",
    legalEntityId: "arcs",
    title: { fr: "Années 80" },
    text: null,
    posterUrl: null,
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    slug: "annees-80",
    opensAt: null,
    venueId: null,
    themeId: null,
    sessions: [],
    ticketTypes: [],
    payment: DEFAULT_PAYMENT,
    status,
    cancellationReason: status === "cancelled" ? "Neige" : null,
    archiveReason: null,
    origin: null,
    offerQuota,
    offerQuotaPerStaff: null,
    buyerRefundHoursBefore: null,
    transferAllowed: true,
    transferInvitations: false,
    resale: { price: null, opens: "sold_out", closesMinutesBefore: 120, feeCents: 0 },
    reportsToSibil: false,
    featured: false,
    soldOut: false,
    partnerLogos: [],
    version: SEEN,
  });
}

describe("Event — le quota de billets offerts", () => {
  it.each<EventStatus>(["draft", "published", "paused"])(
    "se règle quand l'événement est %s, et avance la version",
    (status) => {
      const held = event(status);
      expect(held.setOfferQuota({ offerQuota: 20 }, SEEN)).toBe(true);
      expect(held.toPersistence()).toMatchObject({ offerQuota: 20, version: SEEN + 1 });
    },
  );

  it("s'enlève ; rejoué à la même valeur, rien ne change", () => {
    const held = event("published", 20);
    expect(held.setOfferQuota({ offerQuota: 20 }, SEEN - 1)).toBe(false);
    expect(held.setOfferQuota({ offerQuota: null }, SEEN)).toBe(true);
    expect(held.toPersistence().offerQuota).toBeNull();
  });

  it.each([0, -3, 2.5])("refuse %p : un nombre entier d'au moins 1", (value) => {
    expect(() => event("published").setOfferQuota({ offerQuota: value }, SEEN)).toThrow(
      InvalidOfferQuotaError,
    );
  });

  it.each<EventStatus>(["cancelled", "archived"])("refusé quand l'événement est %s", (status) => {
    expect(() => event(status).setOfferQuota({ offerQuota: 10 }, SEEN)).toThrow(
      EventNotEditableError,
    );
  });

  it("refusé sur une version périmée", () => {
    expect(() => event("published").setOfferQuota({ offerQuota: 10 }, SEEN - 1)).toThrow(
      StaleVersionError,
    );
  });

  it("une copie part sans quota", () => {
    const copy = event("published", 20).copyFor(
      { id: "e2", number: "EV-2026-0043", legalEntityId: "arcs" },
      { day: null, slug: "annees-80-2", nextId: () => "x" },
      { venue: null, theme: null },
    );
    expect(copy.toPersistence().offerQuota).toBeNull();
  });

  it("la part de chaque personne se règle à côté ; absente, elle reste", () => {
    const held = event("draft");
    const { version } = held.toPersistence();
    expect(held.setOfferQuota({ offerQuota: 40, offerQuotaPerStaff: 5 }, version)).toBe(true);
    expect(held.setOfferQuota({ offerQuota: 50 }, version + 1)).toBe(true);
    expect(held.toPersistence()).toMatchObject({ offerQuota: 50, offerQuotaPerStaff: 5 });
    expect(held.setOfferQuota({ offerQuota: 50, offerQuotaPerStaff: null }, version + 2)).toBe(
      true,
    );
    expect(held.offerQuotaPerStaff).toBeNull();
    expect(() =>
      held.setOfferQuota({ offerQuota: 50, offerQuotaPerStaff: 0 }, version + 3),
    ).toThrow(InvalidOfferQuotaError);
  });
});
