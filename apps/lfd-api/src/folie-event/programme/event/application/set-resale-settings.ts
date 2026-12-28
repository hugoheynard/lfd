import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import type { ResaleSettings } from "../domain/value-objects/resale-settings.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetResaleSettingsCommand {
  constructor(
    readonly id: string,
    readonly settings: ResaleSettings,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Règle comment les billets payés d'un événement se revendent (`plan-e6.md`,
 * § 6.1). Un billet déjà en vente garde le prix et les frais annoncés à son
 * vendeur ; fermer la revente le retire. Rejoué, rien ne s'écrit.
 */
@CommandHandler(SetResaleSettingsCommand)
export class SetResaleSettingsHandler implements ICommandHandler<SetResaleSettingsCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  execute(command: SetResaleSettingsCommand): Promise<void> {
    const { price, opens, closesMinutesBefore, feeCents } = command.settings;
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) =>
        event.setResaleSettings(command.settings, command.version)
          ? eventFact(event, EVENT_FACTS.resaleChanged, {
              resalePrice: price,
              resaleOpens: opens,
              resaleClosesMinutesBefore: closesMinutesBefore,
              resaleFeeCents: feeCents,
            })
          : null,
    );
  }
}
