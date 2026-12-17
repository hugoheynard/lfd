import type { SubAccountMenuView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { SubAccountMenuReader } from "../../domain/ports/sub-account-menu.reader.js";
import { GetSubAccountMenuForStaffQuery } from "./get-sub-account-menu-for-staff.query.js";
import { subAccountMenuViewOf } from "./sub-account-menu.view.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

/** La carte d'un sous-compte pour la fiche client ; `menu: null` sans carte. */
@QueryHandler(GetSubAccountMenuForStaffQuery)
export class GetSubAccountMenuForStaffHandler implements IQueryHandler<
  GetSubAccountMenuForStaffQuery,
  SubAccountMenuView
> {
  constructor(
    private readonly menus: SubAccountMenuReader,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: GetSubAccountMenuForStaffQuery): Promise<SubAccountMenuView> {
    const menus = await this.menus.read(query.companyId);
    if (menus.own === null && menus.common === null) {
      await requireKnownClient(this.companies, query.companyId);
    }
    return subAccountMenuViewOf(query.companyId, menus);
  }
}
