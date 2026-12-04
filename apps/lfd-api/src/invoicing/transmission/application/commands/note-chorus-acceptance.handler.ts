import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ChorusDepositRepository } from "../../domain/ports/chorus-deposit.repository.js";
import { chorusGestureOf, noteOnDeposit } from "../chorus-deposit-support.js";
import { NoteChorusAcceptanceCommand } from "./note-chorus-acceptance.command.js";

/**
 * Le geste noté par l'agrégat `ChorusDeposit`, qui en juge l'ordre et les
 * dates ; une ligne au journal de dépôt et un fait, dans une transaction.
 *
 * @throws {ChorusDepositInvoiceNotFoundError} la pièce n'existe pas.
 * @throws les refus de `ChorusDeposit`.
 */
@CommandHandler(NoteChorusAcceptanceCommand)
export class NoteChorusAcceptanceHandler implements ICommandHandler<
  NoteChorusAcceptanceCommand,
  void
> {
  constructor(
    private readonly deposits: ChorusDepositRepository,
    private readonly authors: StaffAuthorDirectory,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: NoteChorusAcceptanceCommand): Promise<void> {
    const { authors, ids, clock } = this;
    const gesture = await chorusGestureOf({ authors, ids, clock }, command);
    await this.uow.run(async () => {
      const noted = await noteOnDeposit(this.deposits, command.invoiceId, (deposit) =>
        deposit.accept(gesture),
      );
      await this.events.publishTraced(noted);
    });
  }
}
