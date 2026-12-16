import type { AdminSubscriptionRow } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { BasketBuyerStanding } from "../../../channels/commerce/basket-buyer-standing.js";
import { Clock } from "../../../../platform/time/clock.js";
import { BasketReader } from "../../domain/ports/basket.reader.js";
import { occurrenceWindowStart } from "../services/occurrence-window.js";
import { ListCompanyBasketsQuery } from "./list-company-baskets.query.js";
import { BasketCompanyNotFoundError } from "../../domain/errors/basket-errors.js";

/**
 * Sert les paniers des **membres** d'une société, nommés. Aucun mur ici : la
 * surface est `@AdminSurface`. Les membres viennent des comptes, par le
 * canal : le bloc ne lit pas l'annuaire. Les échéances suivent la fenêtre
 * du client : quatre semaines passées et celles créées à l'avance.
 *
 * @throws {BasketCompanyNotFoundError} aucun membre, et aucune société à cet identifiant.
 */
@QueryHandler(ListCompanyBasketsQuery)
export class ListCompanyBasketsHandler implements IQueryHandler<
  ListCompanyBasketsQuery,
  readonly AdminSubscriptionRow[]
> {
  constructor(
    private readonly standing: BasketBuyerStanding,
    private readonly baskets: BasketReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: ListCompanyBasketsQuery): Promise<readonly AdminSubscriptionRow[]> {
    const members = await this.standing.membersOf(query.companyId);
    if (members.length === 0) {
      if ((await this.standing.companyName(query.companyId)) === null) {
        throw new BasketCompanyNotFoundError(query.companyId);
      }
      return [];
    }
    return this.baskets.listForBuyers(members, occurrenceWindowStart(this.clock.now()));
  }
}
