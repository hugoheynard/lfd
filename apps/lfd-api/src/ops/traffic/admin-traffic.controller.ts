import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";
import type { TrafficReport } from "@lfd/ops-contract";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../platform/shared/http/zod-body.pipe.js";
import { ReadTrafficQuery } from "./read-traffic.query.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/** Jamais de refus sur la valeur : illisible, le défaut ; hors bornes, la borne. C'est un diagnostic. */
const trafficFilters = z.strictObject({
  minutes: z.string().optional().describe("Fenêtre en minutes, entier de 1 à 1440 ; 60 par défaut"),
});

/**
 * La surface de lecture d'OPS : ce que la gateway a vu passer.
 *
 * **Staff only**, comme toute la carte : elle expose la topologie interne et des
 * messages techniques, et rien de tout ça n'a à sortir côté client.
 *
 * **Lecture seule**, et ce n'est pas provisoire par paresse : OPS observe, il
 * n'agit pas (design §2). Le jour où des actions arriveront, elles seront
 * murées à part — pas glissées ici parce que le contrôleur existait déjà.
 */
@Controller("admin/ops/traffic")
@AdminSurface("ops_health")
export class AdminTrafficController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Le trafic vu par la passerelle : requêtes, erreurs et temps de réponse")
  read(
    @Query(new ZodQuery(trafficFilters)) filters: z.infer<typeof trafficFilters>,
  ): Promise<TrafficReport> {
    return this.queries.execute<ReadTrafficQuery, TrafficReport>(
      new ReadTrafficQuery(filters.minutes),
    );
  }
}
