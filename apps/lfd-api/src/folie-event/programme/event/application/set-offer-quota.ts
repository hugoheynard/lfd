import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetOfferQuotaCommand {
  constructor(
    readonly id: string,
    /** `null` : sans quota. */
    readonly offerQuota: number | null,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Règle le nombre de billets que l'équipe peut offrir pour l'événement
 * (`plan-e2.md`, § 5.5). Rejoué au même quota, rien ne s'écrit.
 */
@CommandHandler(SetOfferQuotaCommand)
export class SetOfferQuotaHandler implements ICommandHandler<SetOfferQuotaCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  execute(command: SetOfferQuotaCommand): Promise<void> {
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) =>
        event.setOfferQuota(command.offerQuota, command.version)
          ? eventFact(event, EVENT_FACTS.offerQuotaChanged, { offerQuota: command.offerQuota })
          : null,
    );
  }
}
