import type { OrderDraftView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { OrderDraftRepository } from "../../domain/ports/order-draft.repository.js";
import { GetOrderDraftQuery } from "./get-order-draft.query.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

/**
 * Rend le brouillon d'une société, son auteur nommé, ou `null` si elle n'en a pas.
 *
 * @throws {UnknownClientError} aucun brouillon, et aucun client à cet identifiant.
 */
@QueryHandler(GetOrderDraftQuery)
export class GetOrderDraftHandler implements IQueryHandler<
  GetOrderDraftQuery,
  OrderDraftView | null
> {
  constructor(
    private readonly drafts: OrderDraftRepository,
    private readonly companies: CompanySnapshots,
    private readonly staff: StaffAuthorDirectory,
  ) {}

  async execute(query: GetOrderDraftQuery): Promise<OrderDraftView | null> {
    const draft = await this.drafts.find(query.companyId);
    if (draft === null) {
      await requireKnownClient(this.companies, query.companyId);
      return null;
    }
    const authors = await this.staff.identify([draft.savedByStaffId]);
    return { ...draft, savedByName: authors.nameOf(draft.savedByStaffId) };
  }
}
