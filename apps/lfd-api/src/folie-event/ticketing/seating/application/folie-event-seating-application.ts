import { Injectable } from "@nestjs/common";
import { instantToLocal } from "@lfd/contracts";

import {
  SeatingApplication,
  type SeatingBooking,
  type SeatingSubject,
} from "../../../../seating/channels/subjects/index.js";
import {
  CompanyWalls,
  SeatingSessions,
  VenueCompanies,
} from "../../../programme/channels/index.js";
import { SeatableTickets } from "../domain/ports/seatable-tickets.js";
import { bookingsOf } from "../domain/session-bookings.js";

/** Des valeurs écrites dans les plans et les salles : elles ne se renomment pas. */
export const SESSION_SUBJECT_TYPE = "folie_event_session";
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
}

/** « Années 80, le 04/07/2027 à 22:00 » : le titre seul ne distingue pas deux séances. */
function labelOf(title: string, startsAt: Date): string {
  const { day, time } = instantToLocal(startsAt);
  return `${title}, le ${day.split("-").reverse().join("/")} à ${time}`;
}
