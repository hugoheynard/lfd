import { Body, Controller, Get, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GetPurchaseOrderPricingQuery } from "../application/get-purchase-order-pricing.js";
import { PricePurchaseOrderLineCommand } from "../application/price-purchase-order-line.js";
import type { PurchaseOrderPricingView } from "../domain/ports/purchase-order-pricing.reader.js";
import { unitPriceSchema, type UnitPriceBody } from "./purchase-order-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les prix des commandes fournisseur** — les lire, et poser celui d'une
 * ligne de brouillon (`plan-stock.md`, § 4.3, § 4.6). Dans la devise de la
 * commande, en unité mineure de son exposant ISO 4217.
 *
 * À part des commandes parce que le coût est une information de direction
 * (§ 2) : le droit est `folie_shop_stock_value`. Monté sous `/folie-shop` :
 * `/folie-shop/admin/purchasing/order-prices`.
 */
@Controller("admin/purchasing/order-prices")
@AdminSurface("folie_shop_stock_value")
export class AdminPurchaseOrderPricesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les prix d'une commande, ligne par ligne, et son total ; 404 si elle n'existe pas. */
  @Get(":id")
  @AgentRead("Les prix d'une commande fournisseur de la Folie Shop, ligne par ligne")
  one(@Param("id") id: string): Promise<PurchaseOrderPricingView> {
    return this.queries.execute<GetPurchaseOrderPricingQuery, PurchaseOrderPricingView>(
      new GetPurchaseOrderPricingQuery(id),
    );
  }

  @Put(":id/lines/:lineId")
  @HttpCode(204)
  @Idempotent("pose un état : le même prix renvoyé ne s'écrit pas")
  async price(
    @Param("id") id: string,
    @Param("lineId") lineId: string,
    @Body(new ZodBody(unitPriceSchema)) body: UnitPriceBody,
  ): Promise<void> {
    await this.commands.execute<PricePurchaseOrderLineCommand, void>(
      new PricePurchaseOrderLineCommand(id, lineId, body.unitPriceMinor),
    );
  }
}
