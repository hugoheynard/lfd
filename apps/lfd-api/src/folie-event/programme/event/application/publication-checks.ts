import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { VenueReader } from "../../venue/domain/ports/venue.reader.js";
import type { Event } from "../domain/entities/event.js";
import type { PublicationConditions } from "../domain/entities/publishability.js";

/** Relit, au moment de mettre en ligne, si la société et le lieu servent encore. */
@Injectable()
export class PublicationChecks {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly venues: VenueReader,
    private readonly clock: Clock,
  ) {}

  /** Les lectures se font une fois pour tout le lot. */
  async for(
    events: readonly Event[],
    scope: CompanyScope,
  ): Promise<(event: Event) => PublicationConditions> {
    const companies = await this.desk.companiesInService();
    const venues = new Set<string>();
    for (const id of new Set(events.flatMap(({ venueId }) => venueId ?? []))) {
      if ((await this.venues.one(id, scope))?.status === "active") {
        venues.add(id);
      }
    }
    const now = this.clock.now();
    return ({ legalEntityId, venueId }) => ({
      now,
      companyInService: companies.has(legalEntityId),
      venueInService: venueId !== null && venues.has(venueId),
    });
  }
}
