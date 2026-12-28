import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { TicketNotFoundError } from "../../tickets/domain/ticket-errors.js";
import { isHeldBy } from "../../tickets/domain/ticket-holder.js";
import { LiveListings } from "./live-listings.js";
import { ResaleListingRepository } from "../domain/ports/resale-listing.repository.js";

export class WithdrawListingCommand {
  constructor(
    readonly accessToken: string | null,
    readonly ticketId: string,
  ) {}
}

/**
 * **Retirer son billet de la vente** (`plan-e6.md`, § 6.2). Sans annonce en
 * cours, rien ne change. Les verrous sont ceux de la mise en vente.
 *
 * @sans-journal Geste anonyme d'un porteur : la trace est l'annonce, `withdrawn`.
 */
@CommandHandler(WithdrawListingCommand)
export class WithdrawListingHandler implements ICommandHandler<WithdrawListingCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly tickets: TicketRepository,
    private readonly purchases: PurchaseLocks,
    private readonly live: LiveListings,
    private readonly listings: ResaleListingRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TicketNotFoundError} le jeton n'ouvre pas ce billet.
   * @throws {TicketBeingBoughtError} quelqu'un est en train de l'acheter.
   */
  async execute({ accessToken, ticketId }: WithdrawListingCommand): Promise<void> {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    const ticket = holder === null ? null : await this.tickets.load(ticketId);
    if (holder === null || ticket === null || !isHeldBy(ticket.snapshot(), holder)) {
      throw new TicketNotFoundError();
    }
    const { purchaseId } = ticket;
    if (purchaseId === null) {
      return;
    }
    const at = this.clock.now();
    await this.unitOfWork.run(async () => {
      await this.purchases.lock(purchaseId);
      const listing = await this.live.freeListingOf(ticketId, at);
      if (listing?.withdraw(at) === true) {
        await this.listings.save(listing);
      }
    });
  }
}
