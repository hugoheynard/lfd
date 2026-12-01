import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { ExternalOrderNumberScope } from "../../domain/entities/external-order-number-scope.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { ExternalOrderNumberSetEvent } from "../../domain/events/external-order-number-acts.event.js";
import { ExternalOrderNumberScopeRepository } from "../../domain/ports/external-order-number-scope.repository.js";
import { StaffDirectory } from "../../domain/ports/staff-directory.js";
import { SetExternalOrderNumberScopeCommand } from "./set-external-order-number-scope.command.js";

/**
 * Règle « Ce client donne une référence de commande » (§ 1) : la société, sa
 * place (site ou non) et ses sites relus dans la transaction, l'agrégat qui juge et ne garde que ce qui
 * change, puis les lignes et leur fait au journal ensemble. Rejoué à
 * l'identique, rien ne change : rien n'est écrit ni journalisé.
 *
 * @throws {CompanyNotFoundError} la société n'existe pas.
 * @throws {ExternalOrderNumberForeignSiteError} un site cité n'est pas un des siens.
 * @throws {ExternalOrderNumberRepeatedSiteError} un site est cité deux fois.
 * @throws {ExternalOrderNumberSitesInheritOnSiteError} un site qui ferait hériter.
 * @throws {ExternalOrderNumberOwnRequiredError} « comme le principal » hors d'un site.
 */
@CommandHandler(SetExternalOrderNumberScopeCommand)
export class SetExternalOrderNumberScopeHandler implements ICommandHandler<
  SetExternalOrderNumberScopeCommand,
  void
> {
  constructor(
    private readonly scopes: ExternalOrderNumberScopeRepository,
    private readonly staff: StaffDirectory,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetExternalOrderNumberScopeCommand): Promise<void> {
    const agent = await this.staff.identify(command.staffUserId);
    await this.uow.run(async () => {
      const scope = await this.scopes.load(command.companyId);
      if (scope === null) {
        throw new CompanyNotFoundError(command.companyId);
      }
      const recorder = {
        staffUserId: command.staffUserId,
        name: agent?.name ?? "",
        role: agent?.role ?? "",
      };
      if (!scope.set(command.payload, this.clock.now(), recorder)) {
        return;
      }
      await this.scopes.save(scope);
      await this.events.publishTraced(factOf(scope, command.payload));
    });
  }
}

/** Le fait du geste : la société telle que demandée, et les dérogations qui changent. */
function factOf(
  scope: ExternalOrderNumberScope,
  request: SetExternalOrderNumberScopeCommand["payload"],
): ExternalOrderNumberSetEvent {
  const siteOverrides = scope.changes
    .filter((change) => change.companyId !== scope.companyId)
    .map((change) => ({
      site: { id: change.companyId, name: change.companyName },
      enabled: change.enabled,
    }));
  return new ExternalOrderNumberSetEvent(
    { id: scope.companyId, name: scope.companyName },
    request.own,
    request.sitesInherit,
    siteOverrides,
  );
}
