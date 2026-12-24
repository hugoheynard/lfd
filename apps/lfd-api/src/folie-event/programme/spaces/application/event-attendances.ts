import { Injectable } from "@nestjs/common";

import { PlaceSpaces } from "../../../../seating/channels/places/index.js";
import { VENUE_SUBJECT } from "../../venue/domain/venue-facts.js";
import {
  eventAttendanceOf,
  venueAttendanceOf,
  type EventAttendance,
} from "../../venue/domain/venue-attendance.js";
import { effectiveSpaces } from "../domain/entities/space-choice.js";
import { SpaceHolders } from "../domain/ports/space-holders.js";

/**
 * **La jauge exploitable d'un événement, à un seul endroit** : l'avertissement d'une
 * séance trop grande et le compteur de la porte lisent le même nombre.
 */
@Injectable()
export class EventAttendances {
  constructor(
    private readonly holders: SpaceHolders,
    private readonly spaces: PlaceSpaces,
  ) {}

  /** @param venue le lieu de l'événement, que l'appelant a déjà lu sous le mur. */
  async of(
    event: { readonly id: string; readonly legalEntityId: string },
    venue: { readonly id: string; readonly maxAttendance: number },
  ): Promise<EventAttendance> {
    const [held] = await this.holders.of([{ type: "event", id: event.id }], [event.legalEntityId]);
    const spaces = await this.spaces.in(VENUE_SUBJECT, [venue.id]);
    const active = spaces.filter(({ archived }) => !archived);
    return eventAttendanceOf(
      venueAttendanceOf(venue.maxAttendance, active).max,
      effectiveSpaces(held?.own ?? null, held?.recurring ?? null, spaces),
    );
  }
}
