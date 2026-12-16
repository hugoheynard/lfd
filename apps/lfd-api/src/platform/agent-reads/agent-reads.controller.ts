import type { AgentReadsView, StaffPermission } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSelfSurface } from "../auth/admin-surface.decorator.js";
import { StaffPermissions } from "../auth/staff.decorator.js";
import { GetAgentReadsQuery } from "./get-agent-reads.query.js";

/**
 * **L'annuaire des lectures de l'agent** — « que puis-je lire ? ».
 *
 * Surface réflexive : la réponse ne contient que les routes permises à qui
 * demande, et chaque route revérifie le droit quand on l'appelle.
 */
@Controller("admin/agent-reads")
@AdminSelfSurface()
export class AgentReadsController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  reads(@StaffPermissions() permissions: readonly StaffPermission[]): Promise<AgentReadsView> {
    return this.queries.execute<GetAgentReadsQuery, AgentReadsView>(
      new GetAgentReadsQuery(permissions),
    );
  }
}
