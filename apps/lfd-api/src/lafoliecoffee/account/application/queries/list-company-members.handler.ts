import type { CompanyMemberView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyMemberReader } from "../../domain/ports/company-member.repository.js";
import { toMemberView } from "./company-member.view.js";
import { ListCompanyMembersQuery } from "./list-company-members.query.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

@QueryHandler(ListCompanyMembersQuery)
export class ListCompanyMembersHandler implements IQueryHandler<
  ListCompanyMembersQuery,
  readonly CompanyMemberView[]
> {
  constructor(
    private readonly members: CompanyMemberReader,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: ListCompanyMembersQuery): Promise<readonly CompanyMemberView[]> {
    const records = await this.members.listOf(query.companyId);
    if (records.length === 0) {
      await requireKnownClient(this.companies, query.companyId);
    }
    return records.map(toMemberView);
  }
}
