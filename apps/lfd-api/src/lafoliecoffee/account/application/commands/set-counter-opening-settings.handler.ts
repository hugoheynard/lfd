import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { CounterOpeningSettingsRepository } from "../../domain/ports/counter-opening-settings.repository.js";
import { SetCounterOpeningSettingsCommand } from "./set-counter-opening-settings.command.js";

/**
 * Pose ce que le comptoir peut ouvrir (§ 3.8). Aucune transition à juger :
 * une bascule se repose dans les deux sens.
 *
 * `@sans-journal` la trace est la ligne elle-même (instant et auteur), comme
 * le plafond des comptes du comptoir.
 */
@CommandHandler(SetCounterOpeningSettingsCommand)
export class SetCounterOpeningSettingsHandler implements ICommandHandler<
  SetCounterOpeningSettingsCommand,
  void
> {
  constructor(
    private readonly settings: CounterOpeningSettingsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(command: SetCounterOpeningSettingsCommand): Promise<void> {
    await this.settings.put({
      counterAccountsEnabled: command.payload.counterAccountsEnabled,
      prospectsEnabled: command.payload.prospectsEnabled,
      updatedAt: this.clock.now(),
      updatedByStaffId: command.staffUserId,
    });
  }
}
