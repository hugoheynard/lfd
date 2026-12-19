import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetBuyerRefundHoursCommand {
  constructor(
    readonly id: string,
    /** `null` : l'acheteur ne peut pas demander de remboursement. */
    readonly buyerRefundHoursBefore: number | null,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Règle jusqu'à combien d'heures avant sa séance l'acheteur peut demander le
 * remboursement d'un billet payé (`plan-e5.md`, § 12.2 q3). Le délai se juge à
 * la demande : le changer ne touche à aucune demande déjà faite. Rejoué au
 * même délai, rien ne s'écrit.
 */
@CommandHandler(SetBuyerRefundHoursCommand)
export class SetBuyerRefundHoursHandler implements ICommandHandler<
  SetBuyerRefundHoursCommand,
  void
> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  execute(command: SetBuyerRefundHoursCommand): Promise<void> {
    const { buyerRefundHoursBefore } = command;
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) =>
        event.setBuyerRefundHours(buyerRefundHoursBefore, command.version)
          ? eventFact(event, EVENT_FACTS.buyerRefundChanged, { buyerRefundHoursBefore })
          : null,
    );
  }
}
