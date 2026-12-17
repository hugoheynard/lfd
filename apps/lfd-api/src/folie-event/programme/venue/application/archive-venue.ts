import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { VenueRepository } from "../domain/ports/venue.repository.js";
import { VENUE_FACTS } from "../domain/venue-facts.js";
import { changeVenue, venueFact } from "./venue-support.js";

export class ArchiveVenueCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Retire du choix, sans rien effacer. Déjà fait, rien ne s'écrit. */
@CommandHandler(ArchiveVenueCommand)
export class ArchiveVenueHandler implements ICommandHandler<ArchiveVenueCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly venues: VenueRepository,
  ) {}

  execute(command: ArchiveVenueCommand): Promise<void> {
    return changeVenue({ desk: this.desk, venues: this.venues }, command, (venue) =>
      venue.archive(command.version) ? venueFact(venue, VENUE_FACTS.archived) : null,
    );
  }
}
