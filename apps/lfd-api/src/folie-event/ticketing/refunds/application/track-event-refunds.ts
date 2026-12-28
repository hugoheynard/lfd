import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { RefundsEventNotFoundError } from "../../purchase/domain/purchase-errors.js";
import { RefundTrackingReader } from "../domain/ports/refund-tracking.reader.js";
import type { FolieEventRefundTrackingView } from "./cancellation.views.js";

/** Une soirée sans décision d'annulation payante : rien à suivre. */
const NOT_DECIDED: FolieEventRefundTrackingView = {
  cancellation: null,
  treatedPurchases: 0,
  remainingPurchases: 0,
  decidedCents: 0,
  refundedCents: 0,
  lastProgressAt: null,
  setAside: [],
};

export class TrackEventRefundsQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Le tableau de suivi** d'une soirée annulée (`plan-e5.md`, § 6.4) : ce que
 * la décision annonçait, combien de commandes l'exécuteur a traitées, ce qui
 * reste, et ce que `payment` a rendu.
 */
@QueryHandler(TrackEventRefundsQuery)
export class TrackEventRefundsHandler implements IQueryHandler<
  TrackEventRefundsQuery,
  FolieEventRefundTrackingView
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly tracking: RefundTrackingReader,
  ) {}

  /** @throws {RefundsEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    staffUserId,
  }: TrackEventRefundsQuery): Promise<FolieEventRefundTrackingView> {
    const wall = await this.walls.of(staffUserId);
    const event = await this.events.of(eventId, wall.legalEntityIds);
    if (event === null) {
      throw new RefundsEventNotFoundError();
    }
    const found = await this.tracking.ofEvent(event.eventId, event.legalEntityId);
    if (found === null) {
      return NOT_DECIDED;
    }
    const { cancellation, lastProgressAt, setAside, ...counts } = found;
    return {
      cancellation: { ...cancellation, decidedAt: cancellation.decidedAt.toISOString() },
      ...counts,
      lastProgressAt: lastProgressAt?.toISOString() ?? null,
      setAside: setAside.map((one) => ({ ...one, setAsideAt: one.setAsideAt.toISOString() })),
    };
  }
}
