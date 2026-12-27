import type { CompanyMemberView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyMemberReader } from "../../domain/ports/company-member.repository.js";
import { SiteHeirsReader } from "../../domain/ports/site-heirs.reader.js";
import { withSiteHeirs } from "../services/with-site-heirs.js";
import { toMemberView } from "./company-member.view.js";
import { ListCompanyMembersQuery } from "./list-company-members.query.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

/**
 * Les personnes qui ont accès à l'espace d'une société, **celles de son compte
 * principal comprises** : la passation les accepte au nom du site, donc la
 * saisie de l'équipe doit pouvoir les choisir.
 */
@QueryHandler(ListCompanyMembersQuery)
export class ListCompanyMembersHandler implements IQueryHandler<
  ListCompanyMembersQuery,
  readonly CompanyMemberView[]
> {
  constructor(
    private readonly members: CompanyMemberReader,
    private readonly heirs: SiteHeirsReader,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: ListCompanyMembersQuery): Promise<readonly CompanyMemberView[]> {
    const [members, heirs] = await Promise.all([
      this.members.listOf(query.companyId),
      this.heirs.heirsOf(query.companyId),
    ]);
    const records = withSiteHeirs(members, heirs);
    if (records.length === 0) {
      await requireKnownClient(this.companies, query.companyId);
    }
    return records.map(toMemberView);
  }
}
