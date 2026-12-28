import { Injectable } from "@nestjs/common";

import { PlaceSpaces } from "../../../../seating/channels/places/index.js";
import { venueAttendanceOf, type VenueAttendance } from "../domain/venue-attendance.js";
import { VENUE_SUBJECT } from "../domain/venue-facts.js";

/**
 * **Le maximum d'un lieu**, pour sa fiche et pour l'événement qui n'a pas dit ses
 * espaces (`EventAttendances`).
 */
@Injectable()
export class VenueAttendances {
  constructor(private readonly spaces: PlaceSpaces) {}

  /** @param venues des lieux que l'appelant a déjà le droit de lire. */
  async of(
    venues: readonly { readonly id: string; readonly maxAttendance: number }[],
  ): Promise<ReadonlyMap<string, VenueAttendance>> {
    const ids = venues.map(({ id }) => id);
    const spaces = (await this.spaces.in(VENUE_SUBJECT, ids)).filter(({ archived }) => !archived);
    return new Map(
      venues.map(({ id, maxAttendance }) => [
        id,
        venueAttendanceOf(
          maxAttendance,
          spaces.filter(({ placeId }) => placeId === id),
        ),
      ]),
    );
  }
}
