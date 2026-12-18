import type { FolieEventCompanyView } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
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
  @AgentRead("Les sociétés que je gère dans Folie Event")
  mine(@StaffUserId() staffUserId: string): Promise<readonly FolieEventCompanyView[]> {
    return this.queries.execute<ListMyCompaniesQuery, readonly FolieEventCompanyView[]>(
      new ListMyCompaniesQuery(staffUserId),
    );
  }
}
