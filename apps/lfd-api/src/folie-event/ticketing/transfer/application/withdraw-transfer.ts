import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { TicketNotFoundError } from "../../tickets/domain/ticket-errors.js";
import { isHeldBy } from "../../tickets/domain/ticket-holder.js";
import { TicketTransferRepository } from "../domain/ports/ticket-transfer.repository.js";

export class WithdrawTransferCommand {
  constructor(
    readonly accessToken: string | null,
    readonly ticketId: string,
  ) {}
}

/**
 * **Reprendre un billet proposé** (`plan-e6.md`, § 5). Sans offre en cours,
 * rien ne change. Acceptée entre-temps, l'offre n'est plus à reprendre : le
 * billet est annulé, et la page de ses billets le dit.
 *
 * @sans-journal Geste anonyme d'un porteur : la trace est la cession, `withdrawn`.
 */
@CommandHandler(WithdrawTransferCommand)
export class WithdrawTransferHandler implements ICommandHandler<WithdrawTransferCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly tickets: TicketRepository,
    private readonly transfers: TicketTransferRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** @throws {TicketNotFoundError} le jeton n'ouvre pas ce billet. */
  async execute({ accessToken, ticketId }: WithdrawTransferCommand): Promise<void> {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    const ticket = holder === null ? null : await this.tickets.load(ticketId);
    if (holder === null || ticket === null || !isHeldBy(ticket.snapshot(), holder)) {
      throw new TicketNotFoundError();
    }
    const at = this.clock.now();
    await this.unitOfWork.run(async () => {
      const transfer = await this.transfers.offeredForUpdate(ticketId);
      if (transfer?.withdraw(at) === true) {
        await this.transfers.save(transfer);
      }
    });
  }
}
