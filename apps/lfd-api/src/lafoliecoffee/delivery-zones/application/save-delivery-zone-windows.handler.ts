import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { DeliveryZoneNotFoundError } from "../domain/delivery-zone-errors.js";
import { DeliveryZoneWindowsUpdatedEvent } from "../domain/delivery-zone.events.js";
import { DeliveryZoneRepository } from "../domain/delivery-zone.repository.js";
import { DeliveryZoneWindowRule } from "../domain/delivery-zone-window-rule.js";
import { DeliveryZoneScheduleRepository } from "../domain/ports/delivery-zone-schedule.repository.js";
import { SaveDeliveryZoneWindowsCommand } from "./save-delivery-zone-windows.command.js";

/**
 * Enregistre la grille d'une zone. Le handler n'arbitre rien : la règle refuse
 * sa plage vide, son pas qui ne divise pas et son badge vide, l'agrégat refuse
 * le chevauchement et la zone générée sans plage. Le fait part avec l'écriture,
 * dans la même unité de travail, et seulement si la grille a changé. Les règles sont construites avant la transaction : une
 * charge refusée n'en ouvre aucune.
 */
@CommandHandler(SaveDeliveryZoneWindowsCommand)
export class SaveDeliveryZoneWindowsHandler implements ICommandHandler<
  SaveDeliveryZoneWindowsCommand,
  void
> {
  constructor(
    private readonly zones: DeliveryZoneRepository,
    private readonly schedules: DeliveryZoneScheduleRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * @throws {DeliveryZoneNotFoundError} la zone n'existe pas.
   * @throws {DeliveryZoneWindowRulesOverlapError} deux règles se chevauchent.
   * @throws {DeliveryZoneGeneratedWithoutRulesError} une source générée sans aucune règle.
   */
  async execute(command: SaveDeliveryZoneWindowsCommand): Promise<void> {
    const rules = command.payload.rules.map((rule) => DeliveryZoneWindowRule.of(rule));
    await this.uow.run(async () => {
      const zone = await this.zones.findById(command.zoneId);
      const schedule = zone === null ? null : await this.schedules.load(command.zoneId);
      if (zone === null || schedule === null) {
        throw new DeliveryZoneNotFoundError(command.zoneId);
      }
      // Rejouer l'enregistrement ne change rien : ni écriture, ni fait.
      if (!schedule.replace(command.payload.source, rules)) {
        return;
      }
      await this.schedules.save(schedule);
      await this.events.publishTraced(
        new DeliveryZoneWindowsUpdatedEvent(zone.id, zone.label, schedule.toPersistence()),
      );
    });
  }
}
