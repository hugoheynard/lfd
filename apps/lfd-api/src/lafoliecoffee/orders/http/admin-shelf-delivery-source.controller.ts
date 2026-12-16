import type { ShelfDeliverySourceView } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { GetShelfDeliverySourceQuery } from "../application/queries/get-shelf-delivery-source.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La vitrine d'une livraison sur stock**, pour la saisie de l'équipe.
 *
 * Sous le droit de la passation (`b2b_place_order:write`, celui de
 * `POST /admin/orders`), pas sous ceux des réglages de la livraison : un
 * commercial qui peut passer la commande doit pouvoir nommer la vitrine
 * qu'elle prendra. Le module l'enregistre AVANT `AdminOrdersController`, dont
 * `GET :id` avalerait sinon le chemin.
 */
@Controller("admin/orders")
@AdminSurface("b2b_orders")
export class AdminShelfDeliverySourceController {
  constructor(private readonly queries: QueryBus) {}

  @Get("shelf-delivery-source")
  @AgentRead("La vitrine d'où part une livraison servie sur stock")
  @RequirePermission("b2b_place_order:write")
  async read(): Promise<ShelfDeliverySourceView> {
    return this.queries.execute<GetShelfDeliverySourceQuery, ShelfDeliverySourceView>(
      new GetShelfDeliverySourceQuery(),
    );
  }
}
