import { instantToLocal } from "@lfd/contracts";
import type { ProductClientsView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { UnknownProductSkuError } from "../../domain/errors/product-trend-errors.js";
import { ProductClientsReader } from "../../domain/ports/product-clients.reader.js";
import { revenuePeriodsOf } from "../../domain/revenue/revenue-periods.js";
import { GetProductClientsQuery } from "./get-product-clients.query.js";

/** Assez pour voir qui porte le produit, assez peu pour une seule requête bornée. */
const PRODUCT_CLIENTS_LIMIT = 100;

/** La période courante du chiffre d'affaires, au jour de Paris. */
@QueryHandler(GetProductClientsQuery)
export class GetProductClientsHandler implements IQueryHandler<
  GetProductClientsQuery,
  ProductClientsView
> {
  constructor(
    private readonly reader: ProductClientsReader,
    private readonly clock: Clock,
  ) {}

  async execute({
    sku,
    period,
    month,
    clientele,
  }: GetProductClientsQuery): Promise<ProductClientsView> {
    const today = instantToLocal(this.clock.now()).day;
    const { current } = revenuePeriodsOf(today, period, month);
    const [name, clients] = await Promise.all([
      this.reader.nameOf(sku),
      this.reader.clients(sku, current, PRODUCT_CLIENTS_LIMIT, clientele),
    ]);
    if (name === null) {
      throw new UnknownProductSkuError(sku);
    }
    return { sku, name, period, from: current.from, to: current.to, clients };
  }
}
