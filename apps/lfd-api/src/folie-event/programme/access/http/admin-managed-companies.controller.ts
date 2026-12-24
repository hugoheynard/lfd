import type { FolieEventCardAccountsView, FolieEventCompanyView } from "@lfd/backoffice-contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { GetCompanyCardAccountsQuery } from "../application/get-company-card-accounts.js";
import { ListMyCompaniesQuery } from "../application/list-my-companies.js";

/**
 * Les sociétés que la personne qui appelle gère : celles pour lesquelles elle
 * peut préparer des événements. Adresse : `/folie-event/admin/companies`.
 */
@Controller("admin/companies")
@AdminSurface("folie_event_programme")
export class AdminManagedCompaniesController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les sociétés que je gère dans Folie Events")
  mine(@StaffUserId() staffUserId: string): Promise<readonly FolieEventCompanyView[]> {
    return this.queries.execute<ListMyCompaniesQuery, readonly FolieEventCompanyView[]>(
      new ListMyCompaniesQuery(staffUserId),
    );
  }

  @Get(":legalEntityId/card-accounts")
  @AgentRead("Les comptes de carte prêts à encaisser pour une société que je gère")
  cardAccounts(
    @Param("legalEntityId") legalEntityId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventCardAccountsView> {
    return this.queries.execute<GetCompanyCardAccountsQuery, FolieEventCardAccountsView>(
      new GetCompanyCardAccountsQuery(legalEntityId, staffUserId),
    );
  }
}
