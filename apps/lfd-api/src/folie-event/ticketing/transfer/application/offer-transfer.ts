import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventLocks, OpenSessions } from "../../../programme/channels/index.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { FolieEventSite } from "../../mails/domain/folie-event-site.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import { RefundWishRepository } from "../../refunds/domain/ports/refund-wish.repository.js";
import { LiveListings } from "../../resale/application/live-listings.js";
import { TicketForSaleError } from "../../resale/domain/resale-errors.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { TicketNotFoundError } from "../../tickets/domain/ticket-errors.js";
import { isHeldBy } from "../../tickets/domain/ticket-holder.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { TicketTransferRepository } from "../domain/ports/ticket-transfer.repository.js";
import { TicketTransfer, type TransferRecipient } from "../domain/ticket-transfer.js";
import {
  TicketAlreadyOfferedError,
  TicketAwaitingRefundError,
  TooManyTransferOffersError,
  TransferSiteMissingError,
} from "../domain/transfer-errors.js";

/** Un e-mail part à chaque offre, vers une adresse que le donneur choisit : il y a une fin. */
export const MAX_OFFERS_PER_TICKET = 10;

export class OfferTransferCommand {
  constructor(
    /** Le jeton du lien d'accès ; `null` : l'en-tête manque. */
    readonly accessToken: string | null,
    readonly ticketId: string,
    readonly recipient: TransferRecipient,
  ) {}
}

/**
 * **Proposer son billet à quelqu'un** (`plan-e6.md`, § 5), par le lien de ses
 * billets. Le billet ne bouge pas ; le destinataire reçoit un lien pour
 * l'accepter. La même offre renvoyée ne fait rien de plus.
 *
 * L'ordre des verrous : l'événement en partage, la commande s'il y en a une —
 * ce que prend une demande de remboursement, les deux ne se croisent donc pas —,
 * puis l'offre.
 *
 * @sans-journal Geste anonyme d'un porteur, sans auteur à nommer : la trace est
 * la cession elle-même.
 */
@CommandHandler(OfferTransferCommand)
export class OfferTransferHandler implements ICommandHandler<OfferTransferCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly tickets: TicketRepository,
    private readonly events: EventLocks,
    private readonly purchases: PurchaseLocks,
    private readonly sessions: OpenSessions,
    private readonly wishes: RefundWishRepository,
    private readonly transfers: TicketTransferRepository,
    private readonly listings: LiveListings,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly site: FolieEventSite,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TicketNotFoundError} le jeton n'ouvre pas ce billet.
   * @throws {TransferSiteMissingError} l'adresse du site n'est pas posée.
   * @throws {TicketAwaitingRefundError} une demande de remboursement attend.
   * @throws {TicketForSaleError} en vente.
   * @throws {TicketAlreadyOfferedError} proposé à quelqu'un d'autre.
   * @throws {TooManyTransferOffersError} proposé trop de fois.
   * @throws les refus de {@link TicketTransfer.offer}.
   */
  async execute({ accessToken, ticketId, recipient }: OfferTransferCommand): Promise<void> {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    if (holder === null) {
      throw new TicketNotFoundError();
    }
    if (this.site.origin() === null) {
      throw new TransferSiteMissingError();
    }
    const at = this.clock.now();
    await this.unitOfWork.run(async () => {
      const seen = await this.tickets.load(ticketId);
      if (seen === null || !isHeldBy(seen.snapshot(), holder)) {
        throw new TicketNotFoundError();
      }
      const event = await this.lock(seen);
      // Relu sous le verrou : un remboursement a pu passer entre les deux.
      const ticket = (await this.tickets.load(ticketId)) ?? seen;
      const found = await this.holders.of(holder);
      const open = await this.sessions.of(ticket.sessionId);
      const transfer = TicketTransfer.offer({
        id: this.ids.next(),
        ticket,
        recipient,
        language: found?.language ?? "fr",
        permissions: event,
        startsAt: open?.session.startsAt ?? ticket.snapshot().print.startsAt,
        at,
      });
      if ((await this.wishes.pendingOfTicket(ticketId)) !== null) {
        throw new TicketAwaitingRefundError();
      }
      if (await this.listings.isForSale(ticket, event.resale, at)) {
        throw new TicketForSaleError();
      }
      if (await this.isAlreadyOffered(transfer)) {
        return;
      }
      if ((await this.transfers.countOf(ticketId)) >= MAX_OFFERS_PER_TICKET) {
        throw new TooManyTransferOffersError();
      }
      if (!(await this.transfers.add(transfer))) {
        // Partie deux fois en même temps : l'autre vient de passer.
        await this.isAlreadyOffered(transfer);
        return;
      }
      await this.mails.transferOffered(transfer.snapshot(), ticket.snapshot());
    });
  }

  private async lock(ticket: Ticket) {
    if (ticket.purchaseId !== null) {
      return (await this.purchases.lock(ticket.purchaseId)).event;
    }
    const event = await this.events.share(ticket.snapshot().eventId);
    if (event === null) {
      throw new TicketNotFoundError();
    }
    return event;
  }

  /** `true` : la même offre court déjà. @throws {TicketAlreadyOfferedError} à quelqu'un d'autre. */
  private async isAlreadyOffered(asked: TicketTransfer): Promise<boolean> {
    const { ticketId, recipient } = asked.snapshot();
    const live = (await this.transfers.offeredForUpdate(ticketId))?.snapshot().recipient;
    if (live === undefined || live === null) {
      return false;
    }
    if (live.email !== recipient?.email) {
      throw new TicketAlreadyOfferedError(live.name);
    }
    return true;
  }
}
