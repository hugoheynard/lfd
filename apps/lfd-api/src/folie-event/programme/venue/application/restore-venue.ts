import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { VenueRepository } from "../domain/ports/venue.repository.js";
import { VENUE_FACTS } from "../domain/venue-facts.js";
import { changeVenue, venueFact } from "./venue-support.js";

export class RestoreVenueCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Remet en service. Déjà fait, rien ne s'écrit. */
@CommandHandler(RestoreVenueCommand)
export class RestoreVenueHandler implements ICommandHandler<RestoreVenueCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly venues: VenueRepository,
  ) {}

  execute(command: RestoreVenueCommand): Promise<void> {
    return changeVenue({ desk: this.desk, venues: this.venues }, command, (venue) =>
      venue.restoreToService(command.version) ? venueFact(venue, VENUE_FACTS.restored) : null,
    );
  }
}
