import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";
import type { CacheMetricsReport } from "@lfd/ops-contract";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../platform/shared/http/zod-body.pipe.js";
import { ReadCacheMetricsQuery } from "./read-cache-metrics.query.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/** Jamais de refus sur la valeur : illisible, le défaut ; hors bornes, la borne. C'est un diagnostic. */
const cacheFilters = z.strictObject({
  days: z.string().optional().describe("Jours lus, entier de 1 à 30 ; 30 par défaut"),
});

/**
 * L'onglet Cache de la santé : les compteurs des objets partagés et les
 * mesures de l'instance. **Staff only**, lecture seule, sous le droit de la
 * page Santé.
 */
@Controller("admin/ops/caches")
@AdminSurface("ops_health")
export class AdminCachesController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les compteurs des caches de l'API")
  read(
    @Query(new ZodQuery(cacheFilters)) filters: z.infer<typeof cacheFilters>,
  ): Promise<CacheMetricsReport> {
    return this.queries.execute<ReadCacheMetricsQuery, CacheMetricsReport>(
      new ReadCacheMetricsQuery(filters.days),
    );
  }
}
