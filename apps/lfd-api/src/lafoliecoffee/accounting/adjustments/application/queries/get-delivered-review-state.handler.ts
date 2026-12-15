import type { DeliveredReviewStateView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DeliveredReviewStateReader } from "../../../../delivery-notes/domain/ports/delivered-review-state.reader.js";
import { GetDeliveredReviewStateQuery } from "./get-delivered-review-state.query.js";

/**
 * **Ce sur quoi la revue du bon remis se rouvre** : le livré et les gestes en
 * place, avec leurs motifs, et les compléments « geste commercial » encore à
 * ramener — lus chez les bons de livraison, qui en sont les propriétaires.
 *
 * @throws {OrderNotFoundError} commande inconnue.
 * @throws {DeliveredCorrectionRefusedError} aucun bon remis.
 */
@QueryHandler(GetDeliveredReviewStateQuery)
export class GetDeliveredReviewStateHandler implements IQueryHandler<
  GetDeliveredReviewStateQuery,
  DeliveredReviewStateView
> {
  constructor(private readonly states: DeliveredReviewStateReader) {}

  execute(query: GetDeliveredReviewStateQuery): Promise<DeliveredReviewStateView> {
    return this.states.stateOf(query.orderId);
  }
}
