import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { PointageHoldSetEvent } from "../../domain/events/pointage.events.js";
import { PointageHoldReader, PointageHoldWriter } from "../../domain/ports/pointage-hold.store.js";
import { SetPointageHoldCommand } from "./set-pointage-hold.command.js";

/**
 * **Allumer ou éteindre le blocage par le pointage**
 * (`plan-pointage-avant-facture.md`, § 28) — un réglage sans transition, donc
 * une écriture directe (CLAUDE.md, § 3.1).
 *
 * - **Allumer** repose la mise en service à l'instant du geste : seuls les
 *   bons soldés à partir de ce jour (et ceux qui portent un rattrapage) sont
 *   tenus d'être pointés. Un mois passé ne se retrouve pas retenu d'un coup.
 * - **Éteindre** garde la mise en service d'avant : plus rien n'est retenu,
 *   et la facture de 23h55 part comme sans pointage.
 * - Le même état ne s'écrit ni ne se trace.
 *
 * Le fait au journal porte l'avant et l'après, dans l'unité de l'écriture.
 */
@CommandHandler(SetPointageHoldCommand)
export class SetPointageHoldHandler implements ICommandHandler<SetPointageHoldCommand, void> {
  constructor(
    private readonly reader: PointageHoldReader,
    private readonly writer: PointageHoldWriter,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetPointageHoldCommand): Promise<void> {
    const before = await this.reader.read();
    if (before !== null && before.holds === command.holds) {
      return;
    }
    const at = this.clock.now();
    const enabledFrom = command.holds || before === null ? at : before.enabledFrom;
    await this.uow.run(async () => {
      await this.writer.write({
        holds: command.holds,
        enabledFrom,
        updatedAt: at,
        updatedByStaffId: command.staffUserId,
      });
      await this.events.publishTraced(
        new PointageHoldSetEvent(before?.holds ?? null, command.holds, enabledFrom),
      );
    });
  }
}
