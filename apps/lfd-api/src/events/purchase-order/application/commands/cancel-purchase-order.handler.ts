import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventNotFoundError } from "../../../event/domain/errors/event-errors.js";
import { EventRepository } from "../../../event/domain/ports/event.repository.js";
import { PurchaseOrderNotFoundError } from "../../domain/errors/purchase-order-errors.js";
import { PurchaseOrderFileRepository } from "../../domain/ports/purchase-order-file.repository.js";
import { CancelPurchaseOrderCommand } from "./cancel-purchase-order.command.js";

/**
 * **Annuler un bon en vigueur.** Rejoué, le geste ne change rien. Admis sur un
 * événement archivé : un événement abandonné laisse des bons à annuler.
 *
 * @sans-journal le bloc des événements n'a pas de journal : le bon garde qui l'a
 * annulé, et quand.
 */
@CommandHandler(CancelPurchaseOrderCommand)
export class CancelPurchaseOrderHandler implements ICommandHandler<
  CancelPurchaseOrderCommand,
  void
> {
  constructor(
    private readonly events: EventRepository,
    private readonly files: PurchaseOrderFileRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: CancelPurchaseOrderCommand): Promise<void> {
    const { eventId, purchaseOrderId, staffUserId } = command;
    const gesture = { by: staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      // Pour son verrou : une émission simultanée attend, ou se juge avant.
      if ((await this.events.load(eventId)) === null) {
        throw new EventNotFoundError(eventId);
      }
      const file = await this.files.loadHolding(eventId, purchaseOrderId);
      if (file === null) {
        throw new PurchaseOrderNotFoundError(purchaseOrderId);
      }
      file.cancel(purchaseOrderId, gesture);
      await this.files.save(file);
    });
  }
}
