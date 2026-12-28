import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";

import {
  CompanyWalls,
  SeatingSessions,
  SeatingSourceSessions,
  VenueCompanies,
  type CompanyWall,
  type SeatingSession,
  type SeatingSourceSession,
} from "../../../../programme/channels/index.js";
import { SeatableTickets } from "../../domain/ports/seatable-tickets.js";
import {
  TicketReplacements,
  type TicketReplacement,
} from "../../domain/ports/ticket-replacements.js";
import type { SeatableTicket } from "../../domain/session-bookings.js";
import { FolieEventSeatingApplication } from "../folie-event-seating-application.js";

const DAY = addDays(instantToLocal(new Date()).day, 30);
const STARTS_AT = parisInstant(DAY, "22:00");
const ARCS = "entity-arcs";

const SESSION: SeatingSession = {
  title: "Années 80",
  startsAt: STARTS_AT,
  endsAt: STARTS_AT,
  venueId: "v1",
  ticketTypes: [
    { id: "dinner", name: "Dîner", onSale: true },
    { id: "early", name: "Prévente", onSale: false },
    { id: "gone", name: "Erreur", onSale: false },
  ],
};

function parisInstant(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new RangeError(`heure inexistante à Paris : ${day} ${time}`);
  }
  return instant;
}

class MarieWalls extends CompanyWalls {
  of(staffUserId: string): Promise<CompanyWall> {
    const legalEntityIds = staffUserId === "marie" ? [ARCS] : [];
    return Promise.resolve({ legalEntityIds, includes: (id) => legalEntityIds.includes(id) });
  }
}

class ArcsSessions extends SeatingSessions {
  constructor(private readonly session: SeatingSession) {
    super();
  }

  of(sessionId: string, companies: readonly string[]): Promise<SeatingSession | null> {
    return Promise.resolve(sessionId === "s1" && companies.includes(ARCS) ? this.session : null);
  }

  endsOf(sessionIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return Promise.resolve(
      new Map(sessionIds.filter((id) => id === "s1").map((id) => [id, this.session.endsAt])),
    );
  }

  startOf(): Promise<Date | null> {
    return Promise.resolve(this.session.startsAt);
  }
}

class ArcsVenues extends VenueCompanies {
  owns(venueId: string, companies: readonly string[]): Promise<boolean> {
    return Promise.resolve(venueId === "v1" && companies.includes(ARCS));
  }
}

class EarlyBirdTickets extends SeatableTickets {
  of(): Promise<readonly SeatableTicket[]> {
    return Promise.resolve([]);
  }

  ticketTypesOf(): Promise<ReadonlySet<string>> {
    return Promise.resolve(new Set(["early"]));
  }
}

/** `s1` remplace `s0`, et partage son rendez-vous avec `s8`. */
class Sources extends SeatingSourceSessions {
  of(): Promise<readonly SeatingSourceSession[]> {
    return Promise.resolve([
      { id: "s0", title: "Années 80", startsAt: STARTS_AT, replaced: true },
      { id: "s8", title: "Années 90", startsAt: STARTS_AT, replaced: false },
    ]);
  }
}

/** De `s0` : `t1` et `t2` ont suivi en `s1`, `t2` a changé de personne depuis ; `t3` est ailleurs. */
class Replacements extends TicketReplacements {
  of(): Promise<readonly TicketReplacement[]> {
    const moved = { bookingRef: "purchase:p1", samePerson: true };
    return Promise.resolve([
      { ...moved, before: "t1", after: "n1", sessionId: "s1" },
      { ...moved, before: "t2", after: "n2", sessionId: "s1", samePerson: false },
      { ...moved, before: "t3", after: "n3", sessionId: "s9", bookingRef: "purchase:p3" },
    ]);
  }

  behind(): Promise<readonly { ticketId: string; sessionId: string }[]> {
    return Promise.resolve([]);
  }
}

const application = (session = SESSION) =>
  new FolieEventSeatingApplication(
    new MarieWalls(),
    new ArcsSessions(session),
    new ArcsVenues(),
    new EarlyBirdTickets(),
    new Sources(),
    new Replacements(),
  );

describe("Folie Events répond au plan de table", () => {
  it("dit la soirée par son titre et sa date, et son lieu", async () => {
    const subject = await application().subject("s1", "marie");
    const [year, month, day] = DAY.split("-");
    expect(subject?.label).toBe(`Années 80, le ${day ?? ""}/${month ?? ""}/${year ?? ""} à 22:00`);
    expect(subject?.place).toEqual({ type: "folie_event_venue", id: "v1" });
    const elsewhere = await application({ ...SESSION, venueId: null }).subject("s1", "marie");
    expect(elsewhere?.place).toBeNull();
  });

  it("garde un tarif retiré tant qu'un de ses billets vit, pas les autres", async () => {
    const subject = await application().subject("s1", "marie");
    expect(subject?.categories).toEqual([
      { id: "dinner", name: "Dîner" },
      { id: "early", name: "Prévente" },
    ]);
  });

  it("dit quand finit une séance, sans mur ; une inconnue est absente", async () => {
    expect([...(await application().endsOf(["s1", "s9"]))]).toEqual([["s1", STARTS_AT]]);
  });

  it("propose le plan de la séance remplacée, avec ses convives, et ceux du rendez-vous, sans", async () => {
    const [replaced, other] = await application().sourcesFor("s1");
    expect([...(replaced?.replacements ?? [])]).toEqual([
      ["t1", "n1"],
      ["t2", "n2"],
    ]);
    expect(other).toMatchObject({ id: "s8", replacements: null });
    expect(other?.label).toContain("Années 90, le ");
  });

  it("dit qui a un remplaçant : pas s'il a changé de personne, ni si sa séance est inconnue", async () => {
    const asked = ["t1", "t2", "t3", "t9"];
    expect([...(await application().replacedGuests("s0", asked))]).toEqual([["t1", STARTS_AT]]);
    const bookings = await application().replacedBookings("s0", ["purchase:p1", "purchase:p3"]);
    expect([...bookings]).toEqual([["purchase:p1", STARTS_AT]]);
  });

  it("le mur : hors de ses sociétés, ni la séance ni le lieu n'existent", async () => {
    expect(await application().subject("s1", "paul")).toBeNull();
    expect(await application().subject("s2", "marie")).toBeNull();
    expect(await application().managesPlace("v1", "marie")).toBe(true);
    expect(await application().managesPlace("v1", "paul")).toBe(false);
  });
});
