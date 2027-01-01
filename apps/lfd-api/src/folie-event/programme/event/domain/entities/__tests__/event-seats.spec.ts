import { CANNOT_SELL } from "./sale-readiness-fixtures.js";
import {
  CapacityBelowTakenError,
  EventHasTakenSeatsError,
  FreeTicketTypeStaysFreeError,
  IllegalEventTransitionError,
  QuotaBelowTakenError,
  SessionHasTakenSeatsError,
  TicketTypeHasTakenSeatsError,
} from "../../errors/event-errors.js";
import { Event } from "../event.js";
import type { EventStatus } from "../event-lifecycle.js";
import { NO_SEATS_IN_USE, type SeatsInUse } from "../seats-in-use.js";
import { DEFAULT_PAYMENT } from "../event-payment.js";

// Les dates sont le sujet : elles ne se comparent qu'entre elles, jamais à l'horloge.
const START = new Date("2026-03-20T21:00:00.000Z");
const END = new Date("2026-03-21T02:00:00.000Z");
const SEEN = 4;
const SESSION = { id: "s1", doorsAt: START, startsAt: START, endsAt: END, capacity: 500 };
const TICKET = {
  id: "t1",
  name: { fr: "Entrée libre" },
  priceCents: 0,
  quota: 300,
  maxPerOrder: 6,
  salesOpenAt: null,
  salesCloseAt: null,
  vatRate: null,
  floorCents: null,
  ceilingCents: null,
  hidden: false,
  steps: [],
};
const TICKET_INPUT = { ...TICKET };
const SESSION_INPUT = {
  id: "s1",
  day: "2026-03-20",
  startTime: "22:00",
  durationMinutes: 300,
  doorsMinutesBefore: 0,
  capacity: 500,
};
const next = () => "n";

function taken(bySession: number, byTicketType: number): SeatsInUse {
  return {
    bySession: new Map([["s1", bySession]]),
    byTicketType: new Map([["t1", byTicketType]]),
  };
}

function event(status: EventStatus): Event {
  return Event.rehydrate({
    id: "e1",
    number: "EV-2026-0042",
    legalEntityId: "arcs",
    title: { fr: "Années 80" },
    text: null,
    posterUrl: "affiche.png",
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    slug: "annees-80",
    opensAt: null,
    venueId: "v1",
    themeId: null,
    sessions: [SESSION],
    ticketTypes: [TICKET],
    status,
    cancellationReason: null,
    archiveReason: null,
    origin: null,
    payment: DEFAULT_PAYMENT,
    offerQuota: null,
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

describe("Event — les places prises (plan-e2, § 7)", () => {
  it("ne repasse pas en brouillon avec des places prises, et dit quoi faire", () => {
    for (const status of ["published", "paused"] as const) {
      const target = event(status);
      expect(() => target.withdraw(SEEN, taken(3, 3))).toThrow(EventHasTakenSeatsError);
      expect(() => target.withdraw(SEEN, taken(3, 3))).toThrow(/3 places prises.*Suspendez/);
      expect(target.status).toBe(status);
      expect(target.version).toBe(SEEN);
    }
  });

  it("repasse en brouillon quand rien n'est pris, ou que tout a été rendu", () => {
    expect(event("published").withdraw(SEEN, NO_SEATS_IN_USE)).toBe(true);
    expect(event("published").withdraw(SEEN, taken(0, 0))).toBe(true);
  });

  it("un brouillon reste sans effet, un annulé refuse avant de compter", () => {
    expect(event("draft").withdraw(SEEN, taken(3, 3))).toBe(false);
    expect(() => event("cancelled").withdraw(SEEN, taken(3, 3))).toThrow(
      IllegalEventTransitionError,
    );
  });

  it("ne compte que les places de ses propres séances", () => {
    const elsewhere = { bySession: new Map([["autre", 9]]), byTicketType: new Map() };
    expect(event("published").withdraw(SEEN, elsewhere)).toBe(true);
  });

  it("n'enlève pas un tarif qui a des places prises", () => {
    expect(() =>
      event("published").setTicketTypes([], next, SEEN, taken(1, 1), CANNOT_SELL),
    ).toThrow(TicketTypeHasTakenSeatsError);
    expect(() =>
      event("published").setTicketTypes([], next, SEEN, taken(1, 1), CANNOT_SELL),
    ).toThrow(/« Entrée libre » a déjà 1 place prise/);
  });

  it("un tarif gratuit qui a des inscrits ne devient pas payant (plan-e4, § 5.1)", () => {
    const paid = [{ ...TICKET_INPUT, priceCents: 1500 }];
    expect(() =>
      event("published").setTicketTypes(paid, next, SEEN, taken(2, 2), CANNOT_SELL),
    ).toThrow(FreeTicketTypeStaysFreeError);
    expect(() =>
      event("published").setTicketTypes(paid, next, SEEN, taken(2, 2), CANNOT_SELL),
    ).toThrow(/« Entrée libre » a déjà 2 places prises à 0 €.*ajoutez un autre tarif/);
  });

  it("ne baisse pas un quota sous les places prises, et nomme le tarif et le nombre", () => {
    const lower = [{ ...TICKET_INPUT, quota: 40 }];
    expect(() =>
      event("published").setTicketTypes(lower, next, SEEN, taken(50, 50), CANNOT_SELL),
    ).toThrow(QuotaBelowTakenError);
    expect(() =>
      event("published").setTicketTypes(lower, next, SEEN, taken(50, 50), CANNOT_SELL),
    ).toThrow(/« Entrée libre ».*50 places prises.*au moins 50/);
  });

  it("baisse un quota jusqu'aux places prises, ou le retire", () => {
    const exact = [{ ...TICKET_INPUT, quota: 50 }];
    expect(
      event("published").setTicketTypes(exact, next, SEEN, taken(50, 50), CANNOT_SELL),
    ).not.toBeNull();
    const open = [{ ...TICKET_INPUT, quota: null }];
    expect(
      event("published").setTicketTypes(open, next, SEEN, taken(50, 50), CANNOT_SELL),
    ).not.toBeNull();
  });

  it("n'enlève pas une séance qui a des places prises, ni ne baisse sa capacité dessous", () => {
    expect(() => event("draft").setSessions([], next, SEEN, taken(2, 2))).toThrow(
      SessionHasTakenSeatsError,
    );
    const lower = [{ ...SESSION_INPUT, capacity: 1 }];
    expect(() => event("draft").setSessions(lower, next, SEEN, taken(2, 0))).toThrow(
      CapacityBelowTakenError,
    );
    const enough = [{ ...SESSION_INPUT, capacity: 300 }];
    expect(event("draft").setSessions(enough, next, SEEN, taken(2, 0))).not.toBeNull();
  });
});
