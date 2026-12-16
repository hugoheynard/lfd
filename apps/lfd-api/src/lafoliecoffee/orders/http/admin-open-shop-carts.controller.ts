import type { AdminOpenShopCartView } from "@lfd/contracts";
import { Controller, Delete, Get, HttpCode, HttpStatus, Param } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { EmptyOpenShopCartCommand } from "../application/commands/empty-open-shop-cart.command.js";
import { ListOpenShopCartsQuery } from "../application/queries/list-open-shop-carts.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les **paniers pros en cours de construction**, vus du staff : ce que les
 * clients composent pour leur société dans la boutique, avant de commander.
 *
 * Sous `b2b_orders`, comme la lecture des commandes : c'est la commande de
 * demain qu'on regarde se former, pas un geste de saisie.
 */
@Controller("admin/shop-carts")
@AdminSurface("b2b_orders")
export class AdminOpenShopCartsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les paniers que les clients pros sont en train de composer")
  @RequirePermission("b2b_orders:read")
  async list(): Promise<readonly AdminOpenShopCartView[]> {
    return this.queries.execute<ListOpenShopCartsQuery, readonly AdminOpenShopCartView[]>(
      new ListOpenShopCartsQuery(),
    );
  }

  /**
   * **« Supprimer »** un panier pro en cours : le panier est vidé, pas
   * détruit — le client retrouve un panier vide, et le panier sort de la
   * liste. Sous le droit d'écriture des commandes. `204` ; `404` si le
   * panier n'existe pas ou n'est pas rattaché à une société.
   */
  @Delete(":cartId")
  @RequirePermission("b2b_orders:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "état : vider un panier déjà vide laisse le même panier vide ; rejouée, la route rend 204 sans rien changer",
  )
  async empty(@Param("cartId") cartId: string): Promise<void> {
    await this.commands.execute<EmptyOpenShopCartCommand, void>(
      new EmptyOpenShopCartCommand(cartId),
    );
  }
}
