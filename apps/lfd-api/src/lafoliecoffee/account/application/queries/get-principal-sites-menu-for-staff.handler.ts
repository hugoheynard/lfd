import type { PrincipalSitesMenuView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { PrincipalSitesMenuReader } from "../../domain/ports/principal-sites-menu.reader.js";
import { GetPrincipalSitesMenuForStaffQuery } from "./get-principal-sites-menu-for-staff.query.js";
import { principalSitesMenuViewOf } from "./sub-account-menu.view.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

/** La carte commune d'un principal pour la fiche client ; `menu: null` sans carte. */
@QueryHandler(GetPrincipalSitesMenuForStaffQuery)
export class GetPrincipalSitesMenuForStaffHandler implements IQueryHandler<
  GetPrincipalSitesMenuForStaffQuery,
  PrincipalSitesMenuView
> {
  constructor(
    private readonly menus: PrincipalSitesMenuReader,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: GetPrincipalSitesMenuForStaffQuery): Promise<PrincipalSitesMenuView> {
    const menu = await this.menus.read(query.companyId);
    if (menu === null) {
      await requireKnownClient(this.companies, query.companyId);
    }
    return principalSitesMenuViewOf(query.companyId, menu);
  }
}
