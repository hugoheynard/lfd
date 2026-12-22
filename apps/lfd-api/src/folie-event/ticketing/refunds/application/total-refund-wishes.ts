import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { PendingRefundWishesReader } from "../domain/ports/pending-refund-wishes.reader.js";
import { RefundWish } from "../domain/refund-wish.js";
import type { FolieEventRefundTotalView } from "./refund.views.js";
import { RefundsEventNotFoundError } from "../../purchase/domain/purchase-errors.js";

export class TotalRefundWishesQuery {
  constructor(
    readonly eventId: string,
    readonly wishIds: readonly string[],
    readonly staffUserId: string,
  ) {}
}

/**
 * **Ce qu'un lot de demandes rendrait** s'il était validé maintenant : le prix
 * payé des seules demandes qui seraient accordées. Une demande déjà tranchée
 * ne compte pas, comme la validation l'ignore.
 */
@QueryHandler(TotalRefundWishesQuery)
export class TotalRefundWishesHandler implements IQueryHandler<
  TotalRefundWishesQuery,
  FolieEventRefundTotalView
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
    wishIds,
    staffUserId,
  }: TotalRefundWishesQuery): Promise<FolieEventRefundTotalView> {
    const scope = await this.scopes.of(staffUserId);
    const event = await this.events.of(eventId, scope.legalEntityIds);
    if (event === null) {
      throw new RefundsEventNotFoundError();
    }
    const now = this.clock.now();
    const asked = new Set(wishIds);
    const pending = await this.wishes.ofEvent(event.eventId, event.legalEntityId);
    const granted = pending.filter(
      (wish) =>
        asked.has(wish.id) && RefundWish.verdictOf(wish.ticket, wish.startsAt, now) === "grant",
    );
    return { amountCents: granted.reduce((total, { priceCents }) => total + priceCents, 0) };
  }
}
