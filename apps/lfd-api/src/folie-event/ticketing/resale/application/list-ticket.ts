import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OpenSessions } from "../../../programme/channels/index.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import { RefundWishRepository } from "../../refunds/domain/ports/refund-wish.repository.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { TicketNotFoundError } from "../../tickets/domain/ticket-errors.js";
import { isHeldBy } from "../../tickets/domain/ticket-holder.js";
import { TermsOfUseDesk } from "../../terms/application/terms-of-use-desk.js";
import { TicketTransferRepository } from "../../transfer/domain/ports/ticket-transfer.repository.js";
import { ResaleListingRepository } from "../domain/ports/resale-listing.repository.js";
import {
  ResaleAwaitingRefundError,
  TicketAlreadyListedError,
  TicketNotResellableError,
  TicketOfferedToSomeoneError,
} from "../domain/resale-errors.js";
import { ResaleListing } from "../domain/resale-listing.js";
import { saleOfType } from "./type-on-sale.js";

export class ListTicketCommand {
  constructor(
    /** Le jeton du lien d'accès ; `null` : l'en-tête manque. */
    readonly accessToken: string | null,
    readonly ticketId: string,
    /** Le prix du vendeur ; `null` quand l'organisateur le fixe. */
    readonly askedCents: number | null,
    /** La version des CGU affichée à côté de la case ; `null` : pas cochée. */
    readonly termsVersionId: string | null,
  ) {}
}

/**
 * **Mettre son billet en vente** (`plan-e6.md`, § 6.2), par le lien de ses
 * billets. Le billet ne bouge pas : il est au vendeur tant que personne ne l'a
 * acheté. La même annonce renvoyée ne fait rien de plus.
 *
 * L'ordre des verrous : l'événement en partage, la commande, puis l'annonce.
 * Donner le billet et en demander l'argent prennent la même commande : les
 * trois ne se croisent jamais.
 *
 * @sans-journal Geste anonyme d'un porteur, sans auteur à nommer : la trace est
 * l'annonce elle-même.
 */
@CommandHandler(ListTicketCommand)
export class ListTicketHandler implements ICommandHandler<ListTicketCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly tickets: TicketRepository,
    private readonly purchases: PurchaseLocks,
    private readonly sessions: OpenSessions,
    private readonly wishes: RefundWishRepository,
    private readonly transfers: TicketTransferRepository,
    private readonly listings: ResaleListingRepository,
    private readonly terms: TermsOfUseDesk,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TicketNotFoundError} le jeton n'ouvre pas ce billet.
   * @throws {ResaleAwaitingRefundError} une demande de remboursement attend.
   * @throws {TicketOfferedToSomeoneError} proposé à quelqu'un.
   * @throws {TicketAlreadyListedError} en vente à un autre prix.
   * @throws {TermsNotAcceptedError} la case des CGU n'est pas cochée.
   * @throws {TermsChangedError} elles ont changé depuis.
   * @throws les refus de {@link ResaleListing.open}.
   */
  async execute({
    accessToken,
    ticketId,
    askedCents,
    termsVersionId,
  }: ListTicketCommand): Promise<void> {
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
      if (seen.purchaseId === null) {
        throw new TicketNotResellableError(
          "Seul un billet payé se revend : un billet gratuit ou offert se rend, ou se donne à quelqu'un.",
        );
      }
      const { event } = await this.purchases.lock(seen.purchaseId);
      // Relu sous le verrou : un remboursement a pu passer entre les deux.
      const ticket = (await this.tickets.load(ticketId)) ?? seen;
      const open = await this.sessions.of(ticket.sessionId);
      const listing = ResaleListing.open({
        id: this.ids.next(),
        ticket,
        askedCents,
        settings: event.resale,
        type: saleOfType(open, ticket.snapshot().ticketTypeId),
        doorsAt: open?.session.doorsAt ?? null,
        at,
      });
      if ((await this.wishes.pendingOfTicket(ticketId)) !== null) {
        throw new ResaleAwaitingRefundError();
      }
      const offer = await this.transfers.offeredForUpdate(ticketId);
      if (offer !== null) {
        throw new TicketOfferedToSomeoneError(offer.snapshot().recipient?.name ?? "quelqu'un");
      }
      const [live] = await this.listings.listedForUpdate([ticketId]);
      if (live === undefined) {
        listing.agree(await this.terms.accept(termsVersionId, at));
        await this.listings.add(listing);
      } else if (!live.isSameAs(listing)) {
        throw new TicketAlreadyListedError();
      }
    });
  }
}
