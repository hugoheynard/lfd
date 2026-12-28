import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { VenueDetails } from "../domain/entities/venue.js";
import { VenueRepository } from "../domain/ports/venue.repository.js";
import { VENUE_FACTS } from "../domain/venue-facts.js";
import { changeVenue, venueFact } from "./venue-support.js";

export class CorrectVenueCommand {
  constructor(
    readonly id: string,
    readonly details: VenueDetails,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Enregistre la fiche entière ; identique, rien ne s'écrit. */
@CommandHandler(CorrectVenueCommand)
export class CorrectVenueHandler implements ICommandHandler<CorrectVenueCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly venues: VenueRepository,
  ) {}

  async execute(command: CorrectVenueCommand): Promise<void> {
    await changeVenue({ desk: this.desk, venues: this.venues }, command, (venue) => {
      const changes = venue.correct(command.details, command.version);
      return changes === null ? null : venueFact(venue, VENUE_FACTS.detailsChanged, { changes });
    });
  }
}
