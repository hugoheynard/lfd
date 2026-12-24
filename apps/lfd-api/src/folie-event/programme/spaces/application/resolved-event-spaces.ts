import { Injectable } from "@nestjs/common";

import { PlaceSpaces } from "../../../../seating/channels/places/index.js";
import { EventSpaces, type EventSpace } from "../../channels/event-spaces.js";
import { VENUE_SUBJECT } from "../../venue/domain/venue-facts.js";
import { effectiveSpaces } from "../domain/entities/space-choice.js";
import { SpaceHolders } from "../domain/ports/space-holders.js";

/** Le choix est au programme, les espaces au plan de table : ils se rejoignent ici. */
@Injectable()
export class ResolvedEventSpaces extends EventSpaces {
  constructor(
    private readonly holders: SpaceHolders,
    private readonly spaces: PlaceSpaces,
  ) {
    super();
  }

  async of(
    eventIds: readonly string[],
    legalEntityIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly EventSpace[]>> {
    const holders = eventIds.map((id) => ({ type: "event" as const, id }));
    const held = await this.holders.of(holders, legalEntityIds);
    const venues = [...new Set(held.flatMap(({ venueId }) => venueId ?? []))];
    const spaces = venues.length === 0 ? [] : await this.spaces.in(VENUE_SUBJECT, venues);
    return new Map(
      held.flatMap(({ holder, venueId, own, recurring }) => {
        const ofVenue = spaces.filter(({ placeId }) => placeId === venueId);
        const chosen = effectiveSpaces(own, recurring, ofVenue);
        return chosen.length === 0 && ofVenue.every(({ archived }) => archived)
          ? []
          : [
              [
                holder.id,
                chosen.map(({ id, name, maxAttendance }) => ({ id, name, maxAttendance })),
              ] as const,
            ];
      }),
    );
  }
}
