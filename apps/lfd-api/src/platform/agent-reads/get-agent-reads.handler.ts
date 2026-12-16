import { hasStaffPermission, type AgentReadsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { AgentReadInventory } from "./agent-read-inventory.js";
import { GetAgentReadsQuery } from "./get-agent-reads.query.js";

/** L'annuaire, réduit à ce que l'appelant a le droit de lire. */
@QueryHandler(GetAgentReadsQuery)
export class GetAgentReadsHandler implements IQueryHandler<GetAgentReadsQuery, AgentReadsView> {
  constructor(private readonly inventory: AgentReadInventory) {}

  execute({ permissions }: GetAgentReadsQuery): Promise<AgentReadsView> {
    const reads = this.inventory
      .all()
      .filter(
        (read) =>
          read.permissions.length === 0 ||
          read.permissions.some((permission) => hasStaffPermission(permissions, permission)),
      );
    return Promise.resolve({ reads });
  }
}
