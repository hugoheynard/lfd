import { instantToLocal } from "@lfd/contracts";
import type { DormantProductsView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { dormantProductsOf } from "../../domain/dormant/dormant-products.js";
import { DormantProductsReader } from "../../domain/ports/dormant-products.reader.js";
import { GetDormantProductsQuery } from "./get-dormant-products.query.js";

/** Une lecture du catalogue servi ; le domaine trie ce qui dort, au jour de Paris. */
@QueryHandler(GetDormantProductsQuery)
export class GetDormantProductsHandler implements IQueryHandler<
  GetDormantProductsQuery,
  DormantProductsView
> {
  constructor(
    private readonly reader: DormantProductsReader,
    private readonly clock: Clock,
  ) {}

  async execute({ days }: GetDormantProductsQuery): Promise<DormantProductsView> {
    const today = instantToLocal(this.clock.now()).day;
    return dormantProductsOf(today, days, await this.reader.servedProducts(today));
  }
}
