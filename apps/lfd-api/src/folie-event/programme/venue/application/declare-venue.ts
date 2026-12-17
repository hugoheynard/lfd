import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { Venue, type VenueDetails } from "../domain/entities/venue.js";
import { VenueRepository } from "../domain/ports/venue.repository.js";
import { VENUE_FACTS } from "../domain/venue-facts.js";
import { venueFact } from "./venue-support.js";

export class DeclareVenueCommand {
  constructor(
    readonly legalEntityId: string,
    readonly details: VenueDetails,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Crée le lieu dans une société en service que la personne gère. Le double clic n'en crée qu'un. */
@CommandHandler(DeclareVenueCommand)
export class DeclareVenueHandler implements ICommandHandler<DeclareVenueCommand, string> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly venues: VenueRepository,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareVenueCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.venue.declare",
        subject: intentSubject("folie-event-venue", command.legalEntityId, command.details),
      },
      CREATED_ID_REPLAY,
      (seal) => this.declare(command, seal),
    );
  }

  private async declare(
    command: DeclareVenueCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { legalEntityId, details, staffUserId } = command;
    const scope = await this.desk.scopeToCreateIn(legalEntityId, staffUserId);
    const venue = Venue.declare({ id: this.ids.next(), legalEntityId }, details);
    await this.desk.write(async () => {
      await this.venues.save(venue, scope);
      await seal(venue.id);
      return venueFact(venue, VENUE_FACTS.declared);
    });
    return venue.id;
  }
}
