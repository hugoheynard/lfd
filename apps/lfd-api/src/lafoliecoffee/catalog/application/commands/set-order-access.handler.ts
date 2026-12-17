import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CatalogItemNotFoundError } from "../../domain/errors/catalog-not-found.error.js";
import { OrderAccessChangedEvent } from "../../domain/events/made-to-order.events.js";
import { ArticleAccesses } from "../../domain/ports/article-accesses.js";
import { CatalogItemRepository } from "../../domain/ports/catalog-item.repository.js";
import { loadOrFail, subjectOf } from "./catalog-decision-support.js";
import { SetOrderAccessCommand } from "./set-order-access.command.js";

/**
 * Règle qui peut commander un article. Permis avant sa validation : c'est ce
 * qui évite d'ouvrir à tous une recette faite pour un client. Un accès effectif
 * inchangé n'écrit pas de fait.
 *
 * @throws {CatalogItemNotFoundError} le SKU n'est plus au catalogue.
 */
@CommandHandler(SetOrderAccessCommand)
export class SetOrderAccessHandler implements ICommandHandler<SetOrderAccessCommand, void> {
  constructor(
    private readonly items: CatalogItemRepository,
    private readonly accesses: ArticleAccesses,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: SetOrderAccessCommand): Promise<void> {
    await this.uow.run(async () => {
      const item = await loadOrFail(this.items, command.sku);
      const access = await this.accesses.load(command.sku);
      if (access === null) {
        throw new CatalogItemNotFoundError(command.sku);
      }
      const before = access.effective;
      access.decide(command.access);
      await this.accesses.save(access, this.clock.now());
      if (access.effective !== before) {
        await this.events.publishTraced(
          new OrderAccessChangedEvent(subjectOf(item), before, access.effective),
        );
      }
    });
  }
}
