import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { ProductSaleUnitUsageView } from "@lfd/pim-contracts";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { GetProductSaleUnitUsageQuery } from "../sale/get-product-sale-unit-usage.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Ce qui fige l'unité de vente des déclinaisons d'une fiche** — lu par la
 * carte « Tarif » avant qu'on essaie (`saisir-un-prix.md`,
 * § 8). Même mur que la fiche.
 */
@AdminSurface("pim_catalog")
@Controller("catalogue/products")
export class ProductSaleUnitUsageController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":id/sale-unit-usage")
  @AgentRead("Ce qui empêche de changer l'unité de vente des déclinaisons d'une fiche")
  saleUnitUsage(@Param("id") id: string): Promise<ProductSaleUnitUsageView> {
    return this.queries.execute<GetProductSaleUnitUsageQuery, ProductSaleUnitUsageView>(
      new GetProductSaleUnitUsageQuery(id),
    );
  }
}
