import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import { EventNotEditableError } from "../../errors/event-errors.js";
import type { EventStatus } from "../event-lifecycle.js";
import { Event } from "../event.js";
import { DEFAULT_PAYMENT } from "../event-payment.js";

const SEEN = 4;

function event(status: EventStatus, reportsToSibil = false): Event {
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
    offerQuota: null,
    offerQuotaPerStaff: null,
    buyerRefundHoursBefore: null,
    transferAllowed: true,
    transferInvitations: false,
    resale: { price: null, opens: "sold_out", closesMinutesBefore: 120, feeCents: 0 },
    reportsToSibil,
    featured: false,
    soldOut: false,
    partnerLogos: [],
    version: SEEN,
  });
}

describe("Event — le réglage SIBIL (plan-e5 § 12.2 q14)", () => {
  it.each<EventStatus>(["draft", "published", "paused"])(
    "se coche quand l'événement est %s, et avance la version",
    (status) => {
      const held = event(status);
      expect(held.setReportsToSibil(true, SEEN)).toBe(true);
      expect(held.toPersistence()).toMatchObject({ reportsToSibil: true, version: SEEN + 1 });
    },
  );

  it("se décoche ; rejoué au même réglage, rien ne change, même sur une version périmée", () => {
    const held = event("published", true);
    expect(held.setReportsToSibil(true, SEEN - 1)).toBe(false);
    expect(held.setReportsToSibil(false, SEEN)).toBe(true);
    expect(held.toPersistence().reportsToSibil).toBe(false);
  });

  it("un brouillon neuf ne relève pas de SIBIL", () => {
    expect(event("draft").toPersistence().reportsToSibil).toBe(false);
  });

  it.each<EventStatus>(["cancelled", "archived"])("refusé quand l'événement est %s", (status) => {
    expect(() => event(status).setReportsToSibil(true, SEEN)).toThrow(EventNotEditableError);
  });

  it("refusé sur une version périmée", () => {
    expect(() => event("published").setReportsToSibil(true, SEEN - 1)).toThrow(StaleVersionError);
  });
});

describe("Event — la mise en avant", () => {
  it("se pose et s'enlève en avançant la version, sans détacher la date de son récurrent", () => {
    const held = event("published");
    expect(held.setFeatured(true, SEEN)).toBe(true);
    expect(held.toPersistence()).toMatchObject({ featured: true, version: SEEN + 1 });
    expect(held.handEdited).toBe(false);
    expect(held.setFeatured(true, SEEN)).toBe(false);
    expect(held.setFeatured(false, SEEN + 1)).toBe(true);
  });

  it.each<EventStatus>(["cancelled", "archived"])("refusée quand l'événement est %s", (status) => {
    expect(() => event(status).setFeatured(true, SEEN)).toThrow(EventNotEditableError);
  });

  it("refusée sur une version périmée", () => {
    expect(() => event("published").setFeatured(true, SEEN - 1)).toThrow(StaleVersionError);
  });
});

describe("Event — déclaré complet", () => {
  it("se pose et se retire, sans détacher la date de son récurrent", () => {
    const held = event("published");
    expect(held.setSoldOut(true, SEEN)).toBe(true);
    expect(held.toPersistence()).toMatchObject({ soldOut: true, version: SEEN + 1 });
    expect(held.handEdited).toBe(false);
    expect(held.setSoldOut(true, SEEN)).toBe(false);
    expect(held.setSoldOut(false, SEEN + 1)).toBe(true);
  });

  it.each<EventStatus>(["cancelled", "archived"])("refusé quand l'événement est %s", (status) => {
    expect(() => event(status).setSoldOut(true, SEEN)).toThrow(EventNotEditableError);
  });
});
