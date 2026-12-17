import { Injectable } from "@nestjs/common";

import type { CompanyScope } from "../../access/domain/company-scope.js";
import { ThemeReader } from "../../theme/domain/ports/theme.reader.js";
import type { ThemeSnapshot } from "../../theme/domain/entities/theme.js";
import { ThemeNotFoundError } from "../../theme/domain/errors/theme-errors.js";
import type { VenueSnapshot } from "../../venue/domain/entities/venue.js";
import { VenueNotFoundError } from "../../venue/domain/errors/venue-errors.js";
import { VenueReader } from "../../venue/domain/ports/venue.reader.js";
import type { Choice } from "../domain/entities/event-choices.js";
import type { EventDetailsChanges } from "../domain/entities/event-details.js";

/** Le lieu et le thème qu'un geste cite, lus dans le périmètre de la personne. */
@Injectable()
export class EventChoiceReader {
  constructor(
    private readonly venues: VenueReader,
    private readonly themes: ThemeReader,
  ) {}

  /** @throws {VenueNotFoundError} inconnu, ou hors périmètre. */
  async venue(id: string | null, scope: CompanyScope): Promise<VenueSnapshot | null> {
    const venue = id === null ? null : await this.venues.one(id, scope);
    if (id !== null && venue === null) {
      throw new VenueNotFoundError();
    }
    return venue;
  }

  /** @throws {ThemeNotFoundError} inconnu, ou hors périmètre. */
  async theme(id: string | null, scope: CompanyScope): Promise<ThemeSnapshot | null> {
    const theme = id === null ? null : await this.themes.one(id, scope);
    if (id !== null && theme === null) {
      throw new ThemeNotFoundError();
    }
    return theme;
  }

  /** Les mêmes changements, le lieu et le thème dits par leur nom. */
  async named(
    { venueId, themeId, ...changes }: EventDetailsChanges,
    scope: CompanyScope,
  ): Promise<Readonly<Record<string, unknown>>> {
    const venue = async (id: string | null) => (await this.venue(id, scope))?.name ?? null;
    const theme = async (id: string | null) => (await this.theme(id, scope))?.name ?? null;
    return {
      ...changes,
      ...(venueId === undefined
        ? {}
        : { venue: { from: await venue(venueId.from), to: await venue(venueId.to) } }),
      ...(themeId === undefined
        ? {}
        : { theme: { from: await theme(themeId.from), to: await theme(themeId.to) } }),
    };
  }
}

export function choiceOf(source: VenueSnapshot | ThemeSnapshot | null): Choice | null {
  return source === null
    ? null
    : {
        id: source.id,
        legalEntityId: source.legalEntityId,
        inService: source.status === "active",
      };
}
