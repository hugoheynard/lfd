import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { DeliveryZoneNotFoundError } from "../domain/delivery-zone-errors.js";
import { DeliveryZoneWindowRule } from "../domain/delivery-zone-window-rule.js";
import { DeliveryZoneScheduleRepository } from "../domain/ports/delivery-zone-schedule.repository.js";
import { SaveDeliveryZoneWindowsCommand } from "./save-delivery-zone-windows.command.js";

/**
 * Enregistre la grille d'une zone. Le handler n'arbitre rien : la règle refuse
 * sa plage vide, son pas qui ne divise pas et son badge vide, l'agrégat refuse
 * le chevauchement. Les règles sont construites avant la transaction : une
 * charge refusée n'en ouvre aucune.
 */
@CommandHandler(SaveDeliveryZoneWindowsCommand)
export class SaveDeliveryZoneWindowsHandler implements ICommandHandler<
  SaveDeliveryZoneWindowsCommand,
  void
> {
  constructor(
    private readonly schedules: DeliveryZoneScheduleRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * @throws {DeliveryZoneNotFoundError} la zone n'existe pas.
   * @throws {DeliveryZoneWindowRulesOverlapError} deux règles se chevauchent.
   */
  async execute(command: SaveDeliveryZoneWindowsCommand): Promise<void> {
    const rules = command.payload.rules.map((rule) => DeliveryZoneWindowRule.of(rule));
    await this.uow.run(async () => {
      const schedule = await this.schedules.load(command.zoneId);
      if (schedule === null) {
        throw new DeliveryZoneNotFoundError(command.zoneId);
      }
      // Rejouer l'enregistrement ne change rien : aucune écriture.
      if (!schedule.replace(command.payload.source, rules)) {
        return;
      }
      await this.schedules.save(schedule);
    });
  }
}
