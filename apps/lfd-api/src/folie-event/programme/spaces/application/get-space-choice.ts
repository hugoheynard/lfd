import type { FolieEventSpaceChoiceView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PlaceSpaces, type PlaceSpace } from "../../../../seating/channels/places/index.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventSpaces, type EventSpace } from "../../channels/event-spaces.js";
import { VENUE_SUBJECT } from "../../venue/domain/venue-facts.js";
import {
  eventAttendanceOf,
  venueAttendanceOf,
  type EventAttendance,
} from "../../venue/domain/venue-attendance.js";
import { effectiveSpaces, type SpaceHolder } from "../domain/entities/space-choice.js";
import { SpaceHolderNotFoundError } from "../domain/errors/space-errors.js";
import { SpaceHolders } from "../domain/ports/space-holders.js";

export class GetSpaceChoiceQuery {
  constructor(
    readonly holder: SpaceHolder,
    readonly staffUserId: string,
  ) {}
}

/** Où il se tient, ce que son lieu propose, et ce qui s'y tient à la même heure. */
@QueryHandler(GetSpaceChoiceQuery)
export class GetSpaceChoiceHandler implements IQueryHandler<
  GetSpaceChoiceQuery,
  FolieEventSpaceChoiceView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly holders: SpaceHolders,
    private readonly spaces: PlaceSpaces,
    private readonly eventSpaces: EventSpaces,
  ) {}

  async execute({ holder, staffUserId }: GetSpaceChoiceQuery): Promise<FolieEventSpaceChoiceView> {
    const { legalEntityIds } = await this.scopes.of(staffUserId);
    const [held] = await this.holders.of([holder], legalEntityIds);
    if (held === undefined) {
      throw new SpaceHolderNotFoundError();
    }
    const { venueId, own, recurring, version } = held;
    const offered = await this.spaces.in(VENUE_SUBJECT, venueId === null ? [] : [venueId]);
    const chosen = effectiveSpaces(own, recurring, offered);
    return {
      version,
      venueId,
      follows: held.recurringEventId !== null && own === null,
      recurringEventId: held.recurringEventId,
      spaces: offered
        .filter((space) => !space.archived || chosen.includes(space))
        .map(({ id, name, archived, maxAttendance }) => ({
          id,
          name,
          archived,
          maxAttendance,
          chosen: chosen.some((one) => one.id === id),
        })),
      attendance:
        held.venueMaxAttendance === null
          ? null
          : attendanceIn(held.venueMaxAttendance, offered, chosen),
      clashes:
        holder.type === "event" ? await this.clashesOf(holder.id, chosen, legalEntityIds) : [],
    };
  }

  /** Deux événements au même endroit à la même heure : on prévient, on ne refuse pas. */
  private async clashesOf(
    eventId: string,
    chosen: readonly PlaceSpace[],
    legalEntityIds: readonly string[],
  ): Promise<FolieEventSpaceChoiceView["clashes"]> {
    if (chosen.length === 0) {
      return [];
    }
    const others = await this.holders.overlapping(eventId, legalEntityIds);
    const ids = [...new Set(others.map((other) => other.eventId))];
    const theirs =
      ids.length === 0
        ? new Map<string, readonly EventSpace[]>()
        : await this.eventSpaces.of(ids, legalEntityIds);
    return others.flatMap(({ eventId: id, title, startsAt }) => {
      const shared = chosen.filter((space) =>
        (theirs.get(id) ?? []).some((one) => one.id === space.id),
      );
      return shared.length === 0
        ? []
        : [
            {
              eventId: id,
              title,
              startsAt: startsAt.toISOString(),
              spaces: shared.map(({ name }) => name),
            },
          ];
    });
  }
}

function attendanceIn(
  entered: number,
  offered: readonly PlaceSpace[],
  chosen: readonly PlaceSpace[],
): EventAttendance {
  const active = offered.filter(({ archived }) => !archived);
  return eventAttendanceOf(venueAttendanceOf(entered, active).max, chosen);
}
