import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { isHeldBy } from "../../tickets/domain/ticket-holder.js";
import { TicketNotFoundError } from "../../tickets/domain/ticket-errors.js";
import { RefundWishRepository } from "../domain/ports/refund-wish.repository.js";
import { RefundWish } from "../domain/refund-wish.js";
import { RefundWishForUnpaidTicketError } from "../domain/refund-wish-errors.js";
import { WishedTickets } from "./wished-tickets.js";

export class AskRefundCommand {
  constructor(
    /** Le jeton du lien d'accès ; `null` : l'en-tête manque. */
    readonly accessToken: string | null,
    readonly ticketId: string,
  ) {}
}

/**
 * **L'acheteur demande le remboursement d'un billet payé** (`plan-e5.md`,
 * § 12.2 q3 et § 12.5), par le lien de ses billets, dans le délai que
 * l'événement accorde. La demande ne rend rien : le billet reste valable
 * jusqu'à ce qu'une personne la valide.
 *
 * Idempotente par nature : une demande déjà en attente sur ce billet laisse
 * tout en l'état (une seule en attente par billet, en SQL). Un jeton qui
 * n'ouvre pas ce billet répond 404, comme un billet inconnu.
 *
 * L'ordre des verrous est celui du remboursement (§ 6.0) : l'événement en
 * partage, puis la commande ; le délai et l'état du billet se lisent dessous.
 */
@CommandHandler(AskRefundCommand)
export class AskRefundHandler implements ICommandHandler<AskRefundCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly tickets: TicketRepository,
    private readonly locks: PurchaseLocks,
    private readonly wished: WishedTickets,
    private readonly wishes: RefundWishRepository,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TicketNotFoundError} le jeton n'ouvre pas ce billet.
   * @throws {RefundWishForUnpaidTicketError} un billet gratuit ou offert.
   * @throws {BuyerRefundNotOfferedError} l'événement ne le permet pas.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   * @throws {RefundWishTicketClosedError} le billet est déjà annulé ou remboursé.
   * @throws {BuyerRefundWindowClosedError} le délai est passé.
   */
  async execute({ accessToken, ticketId }: AskRefundCommand): Promise<void> {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    if (holder === null) {
      throw new TicketNotFoundError();
    }
    const at = this.clock.now();
    await this.unitOfWork.run(async () => {
      const seen = await this.tickets.load(ticketId);
      if (seen === null || !isHeldBy(seen.snapshot(), holder)) {
        throw new TicketNotFoundError();
      }
      const purchaseId = seen.purchaseId;
      if (purchaseId === null) {
        throw new RefundWishForUnpaidTicketError();
      }
      const { purchase, event } = await this.locks.lock(purchaseId);
      if ((await this.wishes.pendingOfTicket(ticketId)) !== null) {
        return;
      }
      const judged = (await this.wished.of(purchase.snapshot())).get(ticketId);
      if (judged === undefined) {
        throw new TicketNotFoundError();
      }
      const wish = RefundWish.ask({
        id: this.ids.next(),
        ticket: judged.ticket,
        hoursBefore: event.buyerRefundHoursBefore,
        startsAt: judged.startsAt,
        at,
      });
      await this.wishes.add(wish);
    });
  }
}
