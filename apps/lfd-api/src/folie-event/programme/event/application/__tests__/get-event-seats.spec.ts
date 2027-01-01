import { TakenSeats, type SeatsTaken } from "../../../../ticketing/channels/index.js";
import type { CompanyScope } from "../../../access/domain/company-scope.js";
import { CompanyAccess } from "../../../access/domain/entities/company-access.js";
import { CompanyScopes } from "../../../access/domain/ports/company-scopes.js";
import { Event } from "../../domain/entities/event.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventReader, type EventRecord } from "../../domain/ports/event.reader.js";
import { GetEventSeatsHandler, GetEventSeatsQuery } from "../get-event-seats.js";
import { DEFAULT_PAYMENT } from "../../domain/entities/event-payment.js";

// Les dates sont le sujet : rien ne les compare à l'horloge.
const START = new Date("2026-03-20T21:00:00.000Z");
const END = new Date("2026-03-21T02:00:00.000Z");
const ARCS = "arcs";

function record(): EventRecord {
  const event = Event.rehydrate({
    id: "e1",
    number: "EV-2026-0001",
    legalEntityId: ARCS,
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
    sessions: [
      { id: "s1", doorsAt: START, startsAt: START, endsAt: END, capacity: 100 },
      { id: "s2", doorsAt: END, startsAt: END, endsAt: END, capacity: 10 },
    ],
    ticketTypes: [
      {
        id: "t1",
        name: { fr: "Entrée" },
        priceCents: 0,
        quota: 50,
        maxPerOrder: 6,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRate: null,
        floorCents: null,
        ceilingCents: null,
        hidden: false,
        steps: [],
      },
      {
        id: "t2",
        name: { fr: "Libre" },
        priceCents: 0,
        quota: null,
        maxPerOrder: 6,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRate: null,
        floorCents: null,
        ceilingCents: null,
        hidden: false,
        steps: [],
      },
    ],
    status: "published",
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
    version: 1,
  });
  return { event: event.toPersistence(), venue: null, theme: null };
}

class Scopes extends CompanyScopes {
  constructor(private readonly companies: readonly string[]) {
    super();
  }
  of(staffUserId: string): Promise<CompanyScope> {
    return Promise.resolve(CompanyAccess.restore(staffUserId, this.companies).scope());
  }
}

class Reader extends EventReader {
  list(): Promise<readonly EventRecord[]> {
    return Promise.resolve([]);
  }
  datesOf(): Promise<readonly EventRecord[]> {
    return Promise.resolve([]);
  }
  one(id: string, scope: CompanyScope): Promise<EventRecord | null> {
    return Promise.resolve(id === "e1" && scope.includes(ARCS) ? record() : null);
  }
}

class Taken extends TakenSeats {
  readonly asked: (readonly string[])[] = [];
  of(eventIds: readonly string[], legalEntityIds: readonly string[]): Promise<SeatsTaken> {
    this.asked.push([...eventIds, ...legalEntityIds]);
    return Promise.resolve({
      bySession: new Map([
        ["s1", 30],
        ["s2", 12],
      ]),
      byTicketType: new Map([["t1", 42]]),
      rankByTicketType: new Map(),
    });
  }
}

function seats(companies: readonly string[] = [ARCS], id = "e1") {
  const taken = new Taken();
  const handler = new GetEventSeatsHandler(new Scopes(companies), new Reader(), taken);
  return { taken, read: () => handler.execute(new GetEventSeatsQuery(id, "staff-1")) };
}

describe("GetEventSeatsHandler — les places d'un événement", () => {
  it("dit les places données et restantes, par séance et par tarif, jamais sous zéro", async () => {
    const { taken, read } = seats();
    await expect(read()).resolves.toEqual({
      sessions: [
        { id: "s1", startsAt: START.toISOString(), capacity: 100, taken: 30, remaining: 70 },
        { id: "s2", startsAt: END.toISOString(), capacity: 10, taken: 12, remaining: 0 },
      ],
      ticketTypes: [
        { id: "t1", name: { fr: "Entrée" }, quota: 50, taken: 42, remaining: 8 },
        { id: "t2", name: { fr: "Libre" }, quota: null, taken: 0, remaining: null },
      ],
    });
    expect(taken.asked).toEqual([["e1", ARCS]]);
  });

  it("404 hors du mur, sans demander les places à la billetterie", async () => {
    const { taken, read } = seats(["isere"]);
    await expect(read()).rejects.toThrow(EventNotFoundError);
    expect(taken.asked).toEqual([]);
  });

  it("404 pour un événement inconnu", async () => {
    await expect(seats([ARCS], "inconnu").read()).rejects.toThrow(EventNotFoundError);
  });
});
