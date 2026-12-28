import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventArticles } from "../../../channels/commerce/index.js";
import { EventSupplierListing } from "../../../supplier/domain/ports/event-supplier-listing.js";
import type { EventSaleUnit } from "../../domain/entities/event-line.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import type { EventLineSupplier } from "../../domain/services/event-line-content.js";
import { SetEventOrderLinesCommand } from "./set-event-order-lines.command.js";

/**
 * **Enregistrer les lignes d'une commande d'événement.** Le catalogue se lit
 * avant la transaction, en une fois : elle ne tient que l'écriture.
 *
 * Par intention : une requête rejouée porte la révision d'avant son propre
 * enregistrement, et se verrait refusée comme si quelqu'un d'autre avait écrit.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur du dernier
 * geste est gardé sur chaque ligne (`updated_by`), une ligne retirée aussi.
 */
@CommandHandler(SetEventOrderLinesCommand)
export class SetEventOrderLinesHandler implements ICommandHandler<SetEventOrderLinesCommand, void> {
  constructor(
    private readonly events: EventRepository,
    private readonly suppliers: EventSupplierListing,
    private readonly articles: EventArticles,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: SetEventOrderLinesCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "events.order.set_lines",
        subject: intentSubject(
          "event-order-lines",
          command.eventId,
          command.orderId,
          command.expectedRevision,
          command.lines,
        ),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.setLines(command, seal),
    );
  }

  private async setLines(
    command: SetEventOrderLinesCommand,
    seal: () => Promise<void>,
  ): Promise<void> {
    const saleUnits = await this.saleUnitsOf(command);
    const lines = command.lines.map((line) => ({
      ...line,
      id: line.id ?? this.ids.next(),
      isNew: line.id === null,
    }));
    const { expectedRevision } = command;
    const gesture = { by: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      const sources = { saleUnits, suppliers: await this.knownSuppliers() };
      event.setOrderLines(command.orderId, { expectedRevision, lines, sources }, gesture);
      await this.events.save(event);
      await seal();
    });
  }

  /** Tous les SKU demandés : lesquels sont neufs, seul l'agrégat le sait. */
  private async saleUnitsOf(
    command: SetEventOrderLinesCommand,
  ): Promise<ReadonlyMap<string, EventSaleUnit>> {
    const skus = [...new Set(command.lines.flatMap(({ sku }) => (sku === null ? [] : [sku])))];
    if (skus.length === 0) {
      return new Map();
    }
    const found = await this.articles.resolve(skus);
    return new Map([...found].map(([sku, article]) => [sku, article.saleUnit]));
  }

  private async knownSuppliers(): Promise<ReadonlyMap<string, EventLineSupplier>> {
    const suppliers = await this.suppliers.listed();
    return new Map(
      suppliers.map(({ id, name, kind, archivedAt }) => [
        id,
        { name, isWorkshop: kind === "workshop", isArchived: archivedAt !== null },
      ]),
    );
  }
}
