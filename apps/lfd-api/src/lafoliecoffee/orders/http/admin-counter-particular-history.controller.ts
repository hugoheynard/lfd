import type { CounterParticularPastOrderView } from "@lfd/backoffice-contracts";
import type { CustomerSkuStat } from "@lfd/contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { ListParticularPastOrdersQuery } from "../application/queries/list-particular-past-orders.query.js";
import { ListParticularSkusQuery } from "../application/queries/list-particular-skus.query.js";

/**
 * **Ce qu'un particulier a déjà commandé**, pour refaire « la même que mardi »
 * à la saisie. Sous le droit de saisir une commande : lire les commandes
 * (`b2b_orders:read`) est un autre droit, que le comptoir n'a pas forcément —
 * d'où des vues sans adresse ni coordonnées.
 */
@Controller("admin/counter/particulars/:buyerUserId")
@AdminSurface("b2b_counter")
export class AdminCounterParticularHistoryController {
  constructor(private readonly queries: QueryBus) {}

  /** Ses trente dernières commandes sans société, avec leurs lignes. */
  @Get("orders")
  @AgentRead("Les dernières commandes d'un particulier, avec leurs lignes, sans ses coordonnées")
  @RequirePermission("b2b_place_order:write")
  orders(
    @Param("buyerUserId") buyerUserId: string,
  ): Promise<readonly CounterParticularPastOrderView[]> {
    return this.queries.execute<
      ListParticularPastOrdersQuery,
      readonly CounterParticularPastOrderView[]
    >(new ListParticularPastOrdersQuery(buyerUserId));
  }

  /** Ses articles les plus repris sur douze mois, au prix public du jour. */
  @Get("skus")
  @AgentRead("Les articles qu'un particulier commande le plus, sur douze mois")
  @RequirePermission("b2b_place_order:write")
  skus(@Param("buyerUserId") buyerUserId: string): Promise<readonly CustomerSkuStat[]> {
    return this.queries.execute<ListParticularSkusQuery, readonly CustomerSkuStat[]>(
      new ListParticularSkusQuery(buyerUserId),
    );
  }
}
