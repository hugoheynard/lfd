import type { DetachedUnpaidOrdersView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { DetachedUnpaidReader } from "../../domain/ports/detached-unpaid.reader.js";
import { readDetachedUnpaid } from "../detached-unpaid-support.js";
import { GetDetachedUnpaidOrdersQuery } from "./detached-unpaid-queries.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

/**
 * Les impayés d'un site détaché, sur la fiche du site ET sur celle de son
 * ancien principal (`sous-comptes.md` §2.1 quater, R3). Le droit est
 * celui du contrôleur ; aucun mur tenant côté staff.
 */
@QueryHandler(GetDetachedUnpaidOrdersQuery)
export class GetDetachedUnpaidOrdersHandler implements IQueryHandler<
  GetDetachedUnpaidOrdersQuery,
  DetachedUnpaidOrdersView
> {
  constructor(
    private readonly reader: DetachedUnpaidReader,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: GetDetachedUnpaidOrdersQuery): Promise<DetachedUnpaidOrdersView> {
    const view = await readDetachedUnpaid(this.reader, query.companyId);
    if (view.orders.length === 0) {
      await requireKnownClient(this.companies, query.companyId);
    }
    return view;
  }
}
