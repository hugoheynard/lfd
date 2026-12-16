import type { StaffShelfStockView } from "@lfd/backoffice-contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { GetStaffShelfStockQuery } from "../application/queries/get-staff-shelf-stock.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Le reste du jour à une vitrine**, pour la saisie de l'équipe.
 *
 * Sous le droit de la passation (`b2b_place_order:write`, celui de
 * `POST /admin/orders`), pas sous celui du comptoir (`handover_counter:read`,
 * qui garde les reçus) : un commercial qui peut passer une commande sur stock
 * doit voir ce qu'elle peut prendre. Le module l'enregistre AVANT
 * `AdminOrdersController`, dont les routes `:id` avaleraient sinon le chemin.
 */
@Controller("admin/orders")
@AdminSurface("b2b_orders")
export class AdminStaffShelfStockController {
  constructor(private readonly queries: QueryBus) {}

  @Get("shelf-stock/:siteId")
  @AgentRead("Le stock restant du jour dans la vitrine d'un site, pour saisir une commande")
  @RequirePermission("b2b_place_order:write")
  async read(@Param("siteId") siteId: string): Promise<StaffShelfStockView> {
    return this.queries.execute<GetStaffShelfStockQuery, StaffShelfStockView>(
      new GetStaffShelfStockQuery(siteId),
    );
  }
}
