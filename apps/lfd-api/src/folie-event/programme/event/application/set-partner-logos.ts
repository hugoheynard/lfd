import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { assertLogosKnown } from "../../posters/application/poster-support.js";
import { PosterLibrary } from "../../posters/domain/poster-library.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { sayPartnerLogo, type PartnerLogo } from "../domain/value-objects/partner-logos.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetPartnerLogosCommand {
  constructor(
    readonly id: string,
    readonly partnerLogos: readonly PartnerLogo[],
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Pose les partenaires que la soirée affiche, dans l'ordre. Rejoué à l'identique, rien ne s'écrit. */
@CommandHandler(SetPartnerLogosCommand)
export class SetPartnerLogosHandler implements ICommandHandler<SetPartnerLogosCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly library: PosterLibrary,
    private readonly clock: Clock,
  ) {}

  async execute(command: SetPartnerLogosCommand): Promise<void> {
    await assertLogosKnown(
      this.library,
      command.partnerLogos.map(({ logoUrl }) => logoUrl),
    );
    await changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) => {
        const from = event.partnerLogos.map(sayPartnerLogo);
        return event.setPartnerLogos(command.partnerLogos, command.version)
          ? eventFact(event, EVENT_FACTS.partnerLogosChanged, {
              from,
              to: event.partnerLogos.map(sayPartnerLogo),
            })
          : null;
      },
    );
  }
}
