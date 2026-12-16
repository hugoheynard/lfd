import type { OrderCutoffWaiverView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { OrderCutoffWaiverRepository } from "../domain/order-cutoff-waiver.repository.js";
import { ListOrderCutoffWaiversQuery } from "./list-order-cutoff-waivers.query.js";
import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../shared/company-snapshot/domain/known-client.js";

/** Les dérogations d'un client, telles que la fiche les affiche. */
@QueryHandler(ListOrderCutoffWaiversQuery)
export class ListOrderCutoffWaiversHandler implements IQueryHandler<
  ListOrderCutoffWaiversQuery,
  readonly OrderCutoffWaiverView[]
> {
  constructor(
    private readonly waivers: OrderCutoffWaiverRepository,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: ListOrderCutoffWaiversQuery): Promise<readonly OrderCutoffWaiverView[]> {
    const waivers = await this.waivers.listFor(query.companyId);
    if (waivers.length === 0) {
      await requireKnownClient(this.companies, query.companyId);
    }
    return waivers;
  }
}
