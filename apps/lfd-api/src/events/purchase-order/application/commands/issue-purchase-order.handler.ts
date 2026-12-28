import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventNotFoundError } from "../../../event/domain/errors/event-errors.js";
import { EventRepository } from "../../../event/domain/ports/event.repository.js";
import { EventSupplierNotFoundError } from "../../../supplier/domain/errors/event-supplier-errors.js";
import { EventSupplierListing } from "../../../supplier/domain/ports/event-supplier-listing.js";
import { PurchaseOrderFileRepository } from "../../domain/ports/purchase-order-file.repository.js";
import { PurchaseOrderNumbering } from "../../domain/ports/purchase-order-numbering.js";
import { purchaseOrderNumber } from "../../domain/value-objects/purchase-order-number.js";
import { IssuePurchaseOrderCommand } from "./issue-purchase-order.command.js";
import { sourceFromEvent } from "./purchase-order-source.js";

/**
 * **Émettre un bon de commande** — rend son identifiant. L'événement se charge
 * d'abord : son verrou fait attendre une autre émission, un déplacement et
 * l'effacement de la personne.
 *
 * @sans-journal le bloc des événements n'a pas de journal : chaque version garde
 * qui l'a émise et qui l'a refermée, et aucune ne s'efface.
 */
@CommandHandler(IssuePurchaseOrderCommand)
export class IssuePurchaseOrderHandler implements ICommandHandler<
  IssuePurchaseOrderCommand,
  string
> {
  constructor(
    private readonly events: EventRepository,
    private readonly suppliers: EventSupplierListing,
    private readonly files: PurchaseOrderFileRepository,
    private readonly numbering: PurchaseOrderNumbering,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: IssuePurchaseOrderCommand): Promise<string> {
    const { eventId, orderId, supplierId, expectedLinesRevision } = command;
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "events.purchase_order.issue",
        subject: intentSubject(
          "event-purchase-order",
          eventId,
          orderId,
          supplierId,
          expectedLinesRevision,
        ),
      },
      CREATED_ID_REPLAY,
      (seal) => this.uow.run(() => this.issue(command, seal)),
    );
  }

  private async issue(
    command: IssuePurchaseOrderCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { eventId, orderId, supplierId, expectedLinesRevision, staffUserId } = command;
    const event = await this.events.load(eventId);
    if (event === null) {
      throw new EventNotFoundError(eventId);
    }
    const order = event.orderToSupply(orderId);
    const entities = await this.suppliers.listed();
    const supplier = entities.find(({ id }) => id === supplierId);
    if (supplier === undefined) {
      throw new EventSupplierNotFoundError(supplierId);
    }
    const organizer = entities.find(({ id }) => id === event.organizer.id);
    const file = await this.files.load(orderId, supplierId);
    const id = this.ids.next();
    const at = this.clock.now();
    file.issue(
      {
        id,
        newNumber: file.number ?? (await this.newNumber(at)),
        source: sourceFromEvent(event, order, supplier, organizer?.name ?? null),
        linesRevision: order.lines.revision,
        expectedLinesRevision,
      },
      { by: staffUserId, at },
    );
    await this.files.save(file);
    await seal(id);
    return id;
  }

  /** L'année est celle de Paris : un bon du 1er janvier à minuit et demi est de la neuve. */
  private async newNumber(at: Date): Promise<string> {
    const year = Number(instantToLocal(at).day.slice(0, 4));
    return purchaseOrderNumber(year, await this.numbering.nextRank(year));
  }
}
