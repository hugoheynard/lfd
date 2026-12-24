import type { FolieEventSpaceChoiceView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PlaceSpaces, type PlaceSpace } from "../../../../seating/channels/places/index.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { SoldTickets } from "../../../ticketing/channels/index.js";
import { EventSpaces } from "../../channels/event-spaces.js";
import { VENUE_SUBJECT } from "../../venue/domain/venue-facts.js";
import {
  eventAttendanceOf,
  venueAttendanceOf,
  type EventAttendance,
} from "../../venue/domain/venue-attendance.js";
import { effectiveSpaces, type SpaceHolder } from "../domain/entities/space-choice.js";
import { SpaceHolderNotFoundError } from "../domain/errors/space-errors.js";
import { SpaceHolders, type OverlappingSession } from "../domain/ports/space-holders.js";

export class GetSpaceChoiceQuery {
  constructor(
    readonly holder: SpaceHolder,
    readonly staffUserId: string,
  ) {}
}

/** Où il se tient, ce que son lieu propose, ce qui s'y tient à la même heure, et ses ventes. */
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
    private readonly tickets: SoldTickets,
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
    const clashes =
      holder.type === "event" ? await this.clashesOf(holder.id, offered, legalEntityIds) : [];
    const busy = new Set(clashes.flatMap((clash) => clash.shared.map(({ id }) => id)));
    const here = new Set(chosen.map(({ id }) => id));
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
          chosen: here.has(id),
          busy: busy.has(id),
        })),
      attendance:
        held.venueMaxAttendance === null
          ? null
          : attendanceIn(held.venueMaxAttendance, offered, chosen),
      clashes: clashes.flatMap(({ shared, startsAt, ...clash }) => {
        const spaces = shared.filter(({ id }) => here.has(id)).map(({ name }) => name);
        return spaces.length === 0 ? [] : [{ ...clash, startsAt: startsAt.toISOString(), spaces }];
      }),
      sold: holder.type === "event" ? await this.soldOf(holder.id, legalEntityIds) : null,
    };
  }

  /** Une séance se tient à la fois : la plus demandée dit combien de places il faut. */
  private async soldOf(eventId: string, legalEntityIds: readonly string[]): Promise<number> {
    const sold = await this.tickets.bySession([eventId], legalEntityIds);
    return Math.max(0, ...sold.values());
  }

  /** Les événements de la même heure, et ce qu'ils prennent parmi les espaces du lieu. */
  private async clashesOf(
    eventId: string,
    offered: readonly PlaceSpace[],
    legalEntityIds: readonly string[],
  ): Promise<readonly Clash[]> {
    if (offered.length === 0) {
      return [];
    }
    const others = await this.holders.overlapping(eventId, legalEntityIds);
    const ids = [...new Set(others.map((other) => other.eventId))];
    const theirs = await this.eventSpaces.of(ids, legalEntityIds);
    return others.map((other) => {
      const taken = new Set((theirs.get(other.eventId) ?? []).map(({ id }) => id));
      return { ...other, shared: offered.filter(({ id }) => taken.has(id)) };
    });
  }
}

/** Un autre événement à la même heure : on prévient, on ne refuse pas. */
interface Clash extends OverlappingSession {
  readonly shared: readonly PlaceSpace[];
}

function attendanceIn(
  entered: number,
  offered: readonly PlaceSpace[],
  chosen: readonly PlaceSpace[],
): EventAttendance {
  const active = offered.filter(({ archived }) => !archived);
  return eventAttendanceOf(venueAttendanceOf(entered, active).max, chosen);
}
