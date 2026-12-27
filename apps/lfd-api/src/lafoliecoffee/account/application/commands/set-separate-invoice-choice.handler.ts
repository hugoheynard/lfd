import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { SeparateInvoiceChoiceSetEvent } from "../../domain/events/separate-invoice-choice-acts.event.js";
import { SeparateInvoiceChoiceRepository } from "../../domain/ports/separate-invoice-choice.repository.js";
import { StaffDirectory } from "../../domain/ports/staff-directory.js";
import { SetSeparateInvoiceChoiceCommand } from "./set-separate-invoice-choice.command.js";

/**
 * Le réglage et son payeur relus dans la transaction, l'agrégat qui juge, puis
 * la ligne et son fait au journal ensemble. Dans l'état demandé déjà : rien
 * n'est écrit ni journalisé.
 *
 * @throws {CompanyNotFoundError} la société n'existe pas.
 * @throws {SeparateInvoiceChoicePaidByPrincipalError} l'ouvrir sur un site payé
 *   par son principal.
 * @throws {SeparateInvoiceChoiceInHouseError} l'ouvrir sur un de nos restaurants.
 */
@CommandHandler(SetSeparateInvoiceChoiceCommand)
export class SetSeparateInvoiceChoiceHandler implements ICommandHandler<
  SetSeparateInvoiceChoiceCommand,
  void
> {
  constructor(
    private readonly choices: SeparateInvoiceChoiceRepository,
    private readonly staff: StaffDirectory,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetSeparateInvoiceChoiceCommand): Promise<void> {
    const agent = await this.staff.identify(command.staffUserId);
    const now = this.clock.now();
    await this.uow.run(async () => {
      const choice = await this.choices.load(command.companyId, now);
      if (choice === null) {
        throw new CompanyNotFoundError(command.companyId);
      }
      const recorder = {
        staffUserId: command.staffUserId,
        name: agent?.name ?? "",
        role: agent?.role ?? "",
      };
      if (!choice.set(command.enabled, now, recorder)) {
        return;
      }
      await this.choices.save(choice);
      await this.events.publishTraced(
        new SeparateInvoiceChoiceSetEvent(choice.company, command.enabled),
      );
    });
  }
}
