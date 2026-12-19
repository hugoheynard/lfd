import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { RefundsEventNotFoundError } from "../../purchase/domain/purchase-errors.js";
import {
  PendingRefundWishesReader,
  type PendingRefundWish,
} from "../domain/ports/pending-refund-wishes.reader.js";
import { RefundWish } from "../domain/refund-wish.js";
import type { FolieEventRefundWishView } from "./refund.views.js";

export class ListRefundWishesQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les demandes de remboursement à valider** d'un événement (`plan-e5.md`,
 * § 12.5), sous `folie_event_refunds`. Chacune dit ce que la validation en
 * ferait maintenant : accordée, ou tombée (billet entré, déjà remboursé,
 * séance commencée). Le mur est celui du programme : l'événement se cherche
 * dans les sociétés de la personne.
 */
@QueryHandler(ListRefundWishesQuery)
export class ListRefundWishesHandler implements IQueryHandler<
  ListRefundWishesQuery,
  readonly FolieEventRefundWishView[]
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly wishes: PendingRefundWishesReader,
    private readonly clock: Clock,
  ) {}

  /** @throws {RefundsEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    staffUserId,
  }: ListRefundWishesQuery): Promise<readonly FolieEventRefundWishView[]> {
    const scope = await this.scopes.of(staffUserId);
    const event = await this.events.of(eventId, scope.legalEntityIds);
    if (event === null) {
      throw new RefundsEventNotFoundError();
    }
    const now = this.clock.now();
    const pending = await this.wishes.ofEvent(event.eventId, event.legalEntityId);
    return pending.map((wish) => viewOf(wish, now));
  }
}

function viewOf(wish: PendingRefundWish, now: Date): FolieEventRefundWishView {
  const verdict = RefundWish.verdictOf(wish.ticket, wish.startsAt, now);
  return {
    id: wish.id,
    purchaseId: wish.purchaseId,
    buyerName: wish.buyerName,
    ticketId: wish.ticket.id,
    ticketCode: wish.ticketCode,
    ticketTypeName: wish.ticketTypeName,
    startsAt: wish.startsAt.toISOString(),
    priceCents: wish.priceCents,
    requestedAt: wish.requestedAt.toISOString(),
    willLapse: verdict === "grant" ? null : verdict,
  };
}
