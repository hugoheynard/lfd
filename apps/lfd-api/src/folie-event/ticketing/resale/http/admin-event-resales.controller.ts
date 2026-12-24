import type { FolieEventResalesPageView } from "@lfd/backoffice-contracts";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ListEventResalesQuery } from "../application/list-event-resales.js";

const PAGE = 50;
const PAGE_MAX = 200;

const resalesPageSchema = z.strictObject({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(PAGE_MAX).default(PAGE),
});
type ResalesPageQuery = z.infer<typeof resalesPageSchema>;

/**
 * Les reventes d'un événement (`plan-e6.md`, § 6.6), sous le droit des inscrits :
 * la liste montre des noms et des e-mails. Un événement d'une autre société répond 404.
 */
@Controller("admin/events")
@AdminSurface("folie_event_guests")
export class AdminEventResalesController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":id/resales")
  @AgentRead(
    "Les billets remis en vente par leurs acheteurs à un événement de Folie Events : en vente, vendus, repris, et si le vendeur est remboursé",
  )
  list(
    @Param("id") id: string,
    @Query(new ZodQuery(resalesPageSchema)) page: ResalesPageQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventResalesPageView> {
    return this.queries.execute<ListEventResalesQuery, FolieEventResalesPageView>(
      new ListEventResalesQuery(id, page, staffUserId),
    );
  }
}
