import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventSupplierNotFoundError } from "../../../supplier/domain/errors/event-supplier-errors.js";
import { EventSupplierListing } from "../../../supplier/domain/ports/event-supplier-listing.js";
import { OpenSupplyOrders } from "../../../supply-order/application/services/open-supply-orders.js";
import type { OrganizingEntity } from "../../domain/entities/event-organizer.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { EventDate } from "../../domain/value-objects/event-date.js";
import { EventName } from "../../domain/value-objects/event-name.js";
import { EventPeriod } from "../../domain/value-objects/event-period.js";
import { ReviseEventCommand } from "./revise-event.command.js";

/**
 * **Renommer, typer ou déplacer un événement, dire qui l'organise.** Tout est validé
 * avant toute écriture : un nom refusé ne laisse pas passer les jours seuls.
 *
 * @sans-journal le bloc des événements n'a pas de journal : un événement ne
 * porte ni argent ni accès, et sa date se relit sur la ligne.
 */
@CommandHandler(ReviseEventCommand)
export class ReviseEventHandler implements ICommandHandler<ReviseEventCommand, void> {
  constructor(
    private readonly events: EventRepository,
    private readonly suppliers: EventSupplierListing,
    private readonly supplyOrders: OpenSupplyOrders,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ReviseEventCommand): Promise<void> {
    const name = command.name === null ? null : EventName.of(command.name);
    const start = command.date === null ? null : EventDate.fromString(command.date);
    const end = command.endDate === null ? null : EventDate.fromString(command.endDate);
    const at = this.clock.now();
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      if (name !== null) {
        event.rename(name, at);
      }
      if (command.kind !== null) {
        event.setKind(command.kind, at);
      }
      if (command.organizerId !== undefined) {
        event.setOrganizer(await this.entity(command.organizerId), at);
      }
      const open = await this.supplyOrders.ofEvent(event.id);
      event.reschedule(revisedPeriod(event.period, start, end), at, open);
      await this.events.save(event);
    });
  }

  /** @throws {EventSupplierNotFoundError} elle n'est pas dans la liste. */
  private async entity(id: string | null): Promise<OrganizingEntity | null> {
    if (id === null) {
      return null;
    }
    const found = (await this.suppliers.listed()).find((supplier) => supplier.id === id);
    if (found === undefined) {
      throw new EventSupplierNotFoundError(id);
    }
    return { id, name: found.name, isArchived: found.archivedAt !== null };
  }
}

/** Les jours demandés ; un premier jour changé seul déplace l'événement sans l'allonger. */
function revisedPeriod(
  current: EventPeriod,
  start: EventDate | null,
  end: EventDate | null,
): EventPeriod {
  if (end === null) {
    return start === null ? current : current.startingOn(start);
  }
  return EventPeriod.of(start ?? current.start, end);
}
