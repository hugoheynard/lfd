import type { MercurialesAcceptingPromotionView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { UnendedMercurialesReader } from "../../domain/ports/unended-mercuriales.reader.js";
import { mercurialesAccepting } from "../../domain/services/mercuriales-accepting.js";
import { ListMercurialesAcceptingPromotionQuery } from "./list-mercuriales-accepting-promotion.query.js";
import { AcceptedPromotionNotFoundError } from "../../domain/errors/mercuriale-promotion-policy-errors.js";
import { PolicyPromotionNamesReader } from "../../domain/ports/policy-promotion-names.reader.js";

/**
 * Lecture seule : le réglage reste du côté de la mercuriale.
 *
 * @throws {AcceptedPromotionNotFoundError} aucune mercuriale, et aucune promotion à cet identifiant.
 */
@QueryHandler(ListMercurialesAcceptingPromotionQuery)
export class ListMercurialesAcceptingPromotionHandler implements IQueryHandler<
  ListMercurialesAcceptingPromotionQuery,
  MercurialesAcceptingPromotionView
> {
  constructor(
    private readonly mercuriales: UnendedMercurialesReader,
    private readonly clock: Clock,
    private readonly promotions: PolicyPromotionNamesReader,
  ) {}

  async execute(
    query: ListMercurialesAcceptingPromotionQuery,
  ): Promise<MercurialesAcceptingPromotionView> {
    const at = this.clock.now();
    const accepting = mercurialesAccepting(
      await this.mercuriales.unendedAt(at),
      query.promotionId,
      at,
    );
    if (
      accepting.length === 0 &&
      !(await this.promotions.namesOf([query.promotionId])).has(query.promotionId)
    ) {
      throw new AcceptedPromotionNotFoundError(query.promotionId);
    }
    return {
      promotionId: query.promotionId,
      count: accepting.length,
      mercuriales: accepting.map((entry) => ({ ...entry })),
    };
  }
}
