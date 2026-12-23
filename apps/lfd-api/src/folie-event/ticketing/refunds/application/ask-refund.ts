import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { standingFrom } from "../../tickets/domain/ticket-lineage.js";
import type { TicketSnapshot } from "../../tickets/domain/ticket.js";
import { isHeldBy } from "../../tickets/domain/ticket-holder.js";
import { TicketNotFoundError } from "../../tickets/domain/ticket-errors.js";
import { LiveListings } from "../../resale/application/live-listings.js";
import { TicketForSaleError } from "../../resale/domain/resale-errors.js";
import { TicketTransferRepository } from "../../transfer/domain/ports/ticket-transfer.repository.js";
import { RefundWishRepository } from "../domain/ports/refund-wish.repository.js";
import { RefundWish } from "../domain/refund-wish.js";
import {
  RefundWishForGivenAwayTicketError,
  RefundWishForGivenTicketError,
  RefundWishForUnpaidTicketError,
} from "../domain/refund-wish-errors.js";
import { WishedTickets, type JudgedTicket } from "./wished-tickets.js";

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
 * Un billet donné ne se demande plus, sauf si la séance a été reportée depuis :
 * le payeur retrouve alors ce droit (`plan-e6.md`, § 5).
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
    private readonly transfers: TicketTransferRepository,
    private readonly listings: LiveListings,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TicketNotFoundError} le jeton n'ouvre pas ce billet.
   * @throws {RefundWishForGivenTicketError} un billet reçu : l'argent est à qui l'a payé.
   * @throws {RefundWishForGivenAwayTicketError} un billet donné, sans report depuis.
   * @throws {RefundWishForUnpaidTicketError} un billet gratuit ou offert.
   * @throws {TicketForSaleError} en vente : le retirer d'abord.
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
      if (holder.kind === "transfer") {
        throw new RefundWishForGivenTicketError();
      }
      const purchaseId = seen.purchaseId;
      if (purchaseId === null) {
        throw new RefundWishForUnpaidTicketError();
      }
      const { purchase, event } = await this.locks.lock(purchaseId);
      const wished = await this.wished.of(purchase.snapshot());
      const judged = wished.get(this.askedFor(seen.snapshot(), wished));
      if (judged === undefined) {
        throw new TicketNotFoundError();
      }
      if ((await this.wishes.pendingOfTicket(judged.ticket.id)) !== null) {
        return;
      }
      if (await this.listings.isForSale(judged.row, event.resale, at)) {
        throw new TicketForSaleError();
      }
      const wish = RefundWish.ask({
        id: this.ids.next(),
        ticket: judged.ticket,
        hoursBefore: event.buyerRefundHoursBefore,
        startsAt: judged.startsAt,
        at,
      });
      await this.wishes.add(wish);
      await this.closeOffer(judged.ticket.id, at);
    });
  }

  /**
   * Le billet dont l'argent est demandé : celui-ci, ou, donné puis reporté,
   * celui qui tient la place aujourd'hui. Le payeur ne connaît que le sien.
   */
  private askedFor(seen: TicketSnapshot, wished: ReadonlyMap<string, JudgedTicket>): string {
    if (seen.cancellationReason !== "transferred") {
      return seen.id;
    }
    const standing = standingFrom(
      seen.id,
      [...wished.values()].map(({ row }) => row),
    );
    if (standing === null || !standing.rescheduled) {
      throw new RefundWishForGivenAwayTicketError();
    }
    return standing.ticket.id;
  }

  /** Demander son argent reprend le billet proposé : il ne peut pas être aux deux. */
  private async closeOffer(ticketId: string, at: Date): Promise<void> {
    const offer = await this.transfers.offeredForUpdate(ticketId);
    if (offer?.withdraw(at) === true) {
      await this.transfers.save(offer);
    }
  }
}
