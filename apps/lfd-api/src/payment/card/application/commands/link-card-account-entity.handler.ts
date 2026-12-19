import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntitiesInService } from "../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { declaredCardAccount } from "../../../../platform/config/card-accounts.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { LinkableEntity } from "../../domain/entities/card-account-entities.js";
import {
  CardAccountNotDeclaredError,
  LinkedEntityNotFoundError,
} from "../../domain/errors/card-account-entity-errors.js";
import { CardAccountEntitiesRepository } from "../../domain/ports/card-account-entities.repository.js";
import { PaymentAccount } from "../../domain/value-objects/payment-account.js";
import { entityLinkedFact } from "../card-account-journal.js";
import { LinkCardAccountEntityCommand } from "./link-card-account-entity.command.js";

/**
 * Rattache un compte du registre à une société en service, et le journalise
 * dans la même transaction. Le compte n'a pas à être prêt (secrets posés) :
 * on le rattache avant de le configurer, et les lectures ne rendent que les
 * comptes prêts.
 */
@CommandHandler(LinkCardAccountEntityCommand)
export class LinkCardAccountEntityHandler implements ICommandHandler<
  LinkCardAccountEntityCommand,
  void
> {
  constructor(
    private readonly links: CardAccountEntitiesRepository,
    private readonly names: EntityNames,
    private readonly inService: EntitiesInService,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {CardAccountNotDeclaredError} le compte n'est pas au registre.
   * @throws {LinkedEntityNotFoundError} la société n'existe pas.
   * @throws {ArchivedEntityNotLinkableError} la société est archivée.
   */
  async execute(command: LinkCardAccountEntityCommand): Promise<void> {
    if (declaredCardAccount(command.account) === null) {
      throw new CardAccountNotDeclaredError(command.account);
    }
    const account = PaymentAccount.of(command.account);
    const entity = await this.entity(command.legalEntityId);
    await this.uow.run(async () => {
      const links = await this.links.load(account);
      if (!links.link(entity, command.staffId, this.clock.now())) {
        return;
      }
      await this.links.save(links);
      await this.journal.append(entityLinkedFact(account, entity));
    });
  }

  private async entity(id: string): Promise<LinkableEntity> {
    const [names, inService] = await Promise.all([this.names.namesOf([id]), this.inService.list()]);
    const name = names.get(id);
    if (name === undefined) {
      throw new LinkedEntityNotFoundError(id);
    }
    return { id, name, inService: inService.some((entity) => entity.id === id) };
  }
}
