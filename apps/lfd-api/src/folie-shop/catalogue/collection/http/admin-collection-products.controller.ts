import { Body, Controller, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AddCollectionProductCommand } from "../application/add-collection-product.js";
import { RemoveCollectionProductCommand } from "../application/remove-collection-product.js";
import { ReorderCollectionProductsCommand } from "../application/reorder-collection-products.js";
import {
  addCollectionProductSchema,
  reorderCollectionProductsSchema,
  type AddCollectionProductBody,
  type ReorderCollectionProductsBody,
} from "./collection-payloads.js";

/**
 * **Les produits d'une collection de la Folie Shop** — y mettre un produit,
 * l'en sortir, les ranger dans l'ordre choisi (`plan-catalogue.md`, § 5.11).
 * La collection se relit par `GET /folie-shop/admin/collections/:id`.
 */
@Controller("admin/collections/:id/products")
@AdminSurface("folie_shop_catalogue")
export class AdminCollectionProductsController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @HttpCode(204)
  @Idempotent(
    "par état : rejoué, le produit est déjà dans la collection, refusé en 409, rien ne s'écrit",
  )
  async add(
    @Param("id") id: string,
    @Body(new ZodBody(addCollectionProductSchema)) body: AddCollectionProductBody,
  ): Promise<void> {
    await this.commands.execute<AddCollectionProductCommand, void>(
      new AddCollectionProductCommand(id, body.productId, body.position),
    );
  }

  @Post(":productId/remove")
  @HttpCode(204)
  @Idempotent(
    "par état : rejoué, le produit n'est plus dans la collection, refusé en 409, rien ne s'écrit",
  )
  async remove(@Param("id") id: string, @Param("productId") productId: string): Promise<void> {
    await this.commands.execute<RemoveCollectionProductCommand, void>(
      new RemoveCollectionProductCommand(id, productId),
    );
  }

  @Patch("order")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejoué, le même ordre ne s'écrit pas et ne journalise rien")
  async reorder(
    @Param("id") id: string,
    @Body(new ZodBody(reorderCollectionProductsSchema)) body: ReorderCollectionProductsBody,
  ): Promise<void> {
    await this.commands.execute<ReorderCollectionProductsCommand, void>(
      new ReorderCollectionProductsCommand(id, body.productIds),
    );
  }
}
