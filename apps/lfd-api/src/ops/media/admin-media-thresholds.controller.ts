import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { MediaThresholdsReport } from "@lfd/ops-contract";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { ReadMediaThresholdsQuery } from "./read-media-thresholds.query.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les seuils de la médiathèque, pour la carte OPS. **Staff only**, lecture
 * seule, comme toute la surface OPS.
 */
@Controller("admin/ops/media")
@AdminSurface("ops_health")
export class AdminMediaThresholdsController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les seuils d'alerte de la médiathèque")
  read(): Promise<MediaThresholdsReport> {
    return this.queries.execute<ReadMediaThresholdsQuery, MediaThresholdsReport>(
      new ReadMediaThresholdsQuery(),
    );
  }
}
