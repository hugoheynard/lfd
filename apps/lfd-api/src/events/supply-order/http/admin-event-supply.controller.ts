import type { EventSupplyDraftView } from "@lfd/backoffice-contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { GetSupplyDraftQuery } from "../application/queries/get-supply-draft.query.js";

/**
 * **« Commander » depuis le bon de l'atelier** : ce qui préremplit la saisie. La
 * commande, elle, se passe par le comptoir.
 */
@Controller("admin/events/:eventId/purchase-orders/:purchaseOrderId/supply")
@AdminSurface("events")
export class AdminEventSupplyController {
  constructor(private readonly queries: QueryBus) {}

  /** Sous le droit d'écrire : ce brouillon ne sert qu'à passer la commande. */
  @Get()
  @AgentRead("Ce qu'un bon de l'atelier met dans la commande, et ce qui l'empêche de se commander")
  @RequirePermission("events:write")
  draft(
    @Param("eventId") eventId: string,
    @Param("purchaseOrderId") purchaseOrderId: string,
  ): Promise<EventSupplyDraftView> {
    return this.queries.execute<GetSupplyDraftQuery, EventSupplyDraftView>(
      new GetSupplyDraftQuery(eventId, purchaseOrderId),
    );
  }
}
