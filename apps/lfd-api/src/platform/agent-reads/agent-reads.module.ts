import { Module } from "@nestjs/common";

import { AgentReadInventory } from "./agent-read-inventory.js";
import { AgentReadsController } from "./agent-reads.controller.js";
import { GetAgentReadsHandler } from "./get-agent-reads.handler.js";

/** L'annuaire des lectures de l'agent (`documentation/ops/lecture-par-l-agent.md`). */
@Module({
  controllers: [AgentReadsController],
  providers: [AgentReadInventory, GetAgentReadsHandler],
})
export class AgentReadsModule {}
