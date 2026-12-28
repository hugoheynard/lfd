import { Injectable } from "@nestjs/common";
import { instantToLocal } from "@lfd/contracts";

import {
  SeatingApplication,
  type SeatingBooking,
  type SeatingSource,
  type SeatingSubject,
} from "../../../../seating/channels/subjects/index.js";
import {
  CompanyWalls,
  SeatingSessions,
  SeatingSourceSessions,
  VenueCompanies,
} from "../../../programme/channels/index.js";
import { SeatableTickets } from "../domain/ports/seatable-tickets.js";
import { TicketReplacements, type TicketReplacement } from "../domain/ports/ticket-replacements.js";
import { SESSION_SUBJECT_TYPE } from "../domain/seating-subject.js";
import { bookingsOf } from "../domain/session-bookings.js";

/** Une valeur écrite dans les salles : elle ne se renomme pas. */
export const VENUE_PLACE_TYPE = "folie_event_venue";

/**
 * **Folie Event répond au plan de table** (`plan-de-table.md`, § 9) : le sujet
 * est une séance, le lieu un lieu du programme, un convive un billet, et le mur
 * celui des sociétés que la personne gère.
 */
@Injectable()
export class FolieEventSeatingApplication extends SeatingApplication {
  readonly subjectType = SESSION_SUBJECT_TYPE;
  readonly placeType = VENUE_PLACE_TYPE;

  constructor(
    private readonly walls: CompanyWalls,
    private readonly sessions: SeatingSessions,
    private readonly venues: VenueCompanies,
    private readonly tickets: SeatableTickets,
    private readonly sourceSessions: SeatingSourceSessions,
    private readonly replacements: TicketReplacements,
  ) {
    super();
  }

  async subject(sessionId: string, staffUserId: string): Promise<SeatingSubject | null> {
    const { legalEntityIds } = await this.walls.of(staffUserId);
    const session = await this.sessions.of(sessionId, legalEntityIds);
    if (session === null) {
      return null;
    }
    const { title, startsAt, endsAt, venueId, ticketTypes } = session;
    // Un tarif retiré de la vente reste une catégorie tant qu'un de ses billets vit.
    const held = await this.tickets.ticketTypesOf(sessionId);
    return {
      label: labelOf(title, startsAt),
      place: venueId === null ? null : { type: VENUE_PLACE_TYPE, id: venueId },
      startsAt,
      endsAt,
      categories: ticketTypes
        .filter(({ id, onSale }) => onSale || held.has(id))
        .map(({ id, name }) => ({ id, name })),
    };
  }

  async managesPlace(venueId: string, staffUserId: string): Promise<boolean> {
    const { legalEntityIds } = await this.walls.of(staffUserId);
    return this.venues.owns(venueId, legalEntityIds);
  }

  async liveBookings(sessionId: string): Promise<readonly SeatingBooking[]> {
    return bookingsOf(await this.tickets.of(sessionId));
  }

  endsOf(sessionIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return this.sessions.endsOf(sessionIds);
  }

  async sourcesFor(sessionId: string): Promise<readonly SeatingSource[]> {
    const sources: SeatingSource[] = [];
    for (const { id, title, startsAt, replaced } of await this.sourceSessions.of(sessionId)) {
      const moved = replaced ? await this.replacements.of(id) : null;
      sources.push({
        id,
        label: labelOf(title, startsAt),
        replacements:
          moved === null
            ? null
            : new Map(
                moved
                  .filter((replacement) => replacement.sessionId === sessionId)
                  .map(({ before, after }) => [before, after]),
              ),
      });
    }
    return sources;
  }

  replacedGuests(
    sessionId: string,
    guestRefs: readonly string[],
  ): Promise<ReadonlyMap<string, Date>> {
    return this.replacedUntil(sessionId, guestRefs, ({ before, samePerson }) =>
      samePerson ? before : null,
    );
  }

  replacedBookings(
    sessionId: string,
    bookingRefs: readonly string[],
  ): Promise<ReadonlyMap<string, Date>> {
    return this.replacedUntil(sessionId, bookingRefs, ({ bookingRef }) => bookingRef);
  }

  /** La fin de la séance où vit le remplaçant, par référence demandée. */
  private async replacedUntil(
    sessionId: string,
    refs: readonly string[],
    refOf: (replacement: TicketReplacement) => string | null,
  ): Promise<ReadonlyMap<string, Date>> {
    if (refs.length === 0) {
      return new Map();
    }
    const asked = new Set(refs);
    const moved = await this.replacements.of(sessionId);
    const ends = await this.sessions.endsOf([...new Set(moved.map((one) => one.sessionId))]);
    return new Map(
      moved.flatMap((replacement) => {
        const ref = refOf(replacement);
        const endsAt = ends.get(replacement.sessionId);
        return ref === null || endsAt === undefined || !asked.has(ref)
          ? []
          : [[ref, endsAt] as const];
      }),
    );
  }
}

/** « Années 80, le 04/07/2027 à 22:00 » : le titre seul ne distingue pas deux séances. */
function labelOf(title: string, startsAt: Date): string {
  const { day, time } = instantToLocal(startsAt);
  return `${title}, le ${day.split("-").reverse().join("/")} à ${time}`;
}
