import type { FolieShopProductSummaryView, FolieShopProductView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { ProductSummaryView } from "../domain/ports/product.reader.js";
import { ArchiveProductCommand } from "../lifecycle/archive-product.js";
import { DeclareProductAxesCommand } from "../lifecycle/declare-product-axes.js";
import { DeleteProductCommand } from "../lifecycle/delete-product.js";
import { DraftProductCommand } from "../lifecycle/draft-product.js";
import { GetProductQuery, type ProductDetailView } from "../lifecycle/get-product.js";
import { ListProductsQuery } from "../lifecycle/list-products.js";
import { MoveProductCommand } from "../lifecycle/move-product.js";
import { RenameProductCommand } from "../lifecycle/rename-product.js";
import { RestoreProductCommand } from "../lifecycle/restore-product.js";
import { SetProductionReferenceCommand } from "../details/set-production-reference.js";
import {
  declareProductAxesSchema,
  draftProductSchema,
  listProductsQuerySchema,
  moveProductSchema,
  renameProductSchema,
  setProductionReferenceSchema,
  type DeclareProductAxesBody,
  type DraftProductBody,
  type ListProductsQuery as ListProductsFilter,
  type MoveProductBody,
  type RenameProductBody,
  type SetProductionReferenceBody,
} from "./product-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les produits de la Folie Shop** — la liste, un produit, et les gestes sur
 * le produit lui-même : créer un brouillon, renommer, ranger dans une
 * catégorie, déclarer les axes, poser la référence de modèle, archiver,
 * restaurer, supprimer depuis l'archive (`plan-catalogue.md`, § 5.4, § 5.7). Les déclinaisons ont leur
 * contrôleur (`AdminProductVariantsController`).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/products`.
 */
@Controller("admin/products")
@AdminSurface("folie_shop_catalogue")
export class AdminProductsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les brouillons (`?status=draft`, par défaut) ou les archivés, d'une catégorie (`?categoryId=`). */
  @Get()
  @AgentRead("Les produits de la Folie Shop, brouillons ou archivés")
  list(
    @Query(new ZodQuery(listProductsQuerySchema)) query: ListProductsFilter,
  ): Promise<readonly FolieShopProductSummaryView[]> {
    return this.queries.execute<ListProductsQuery, readonly ProductSummaryView[]>(
      new ListProductsQuery({ status: query.status, categoryId: query.categoryId ?? null }),
    );
  }

  /**
   * Un produit, ses axes, ses déclinaisons (avec leur prix le plus bas des
   * 30 jours), le nom de sa catégorie et ses manques de publication ; 404 s'il
   * n'existe pas ou a été supprimé.
   */
  @Get(":id")
  @AgentRead("Un produit de la Folie Shop : déclinaisons, prix et manques")
  one(@Param("id") id: string): Promise<FolieShopProductView> {
    return this.queries.execute<GetProductQuery, ProductDetailView>(new GetProductQuery(id));
  }

  @Post()
  async draft(
    @Body(new ZodBody(draftProductSchema)) body: DraftProductBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DraftProductCommand, string>(
      new DraftProductCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id/name")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejoué, le même nom laisse le produit tel quel et ne journalise rien",
  )
  async rename(
    @Param("id") id: string,
    @Body(new ZodBody(renameProductSchema)) body: RenameProductBody,
  ): Promise<void> {
    await this.commands.execute<RenameProductCommand, void>(
      new RenameProductCommand(id, body.name),
    );
  }

  @Patch(":id/category")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, la même catégorie laisse le produit à sa place et ne journalise rien",
  )
  async move(
    @Param("id") id: string,
    @Body(new ZodBody(moveProductSchema)) body: MoveProductBody,
  ): Promise<void> {
    await this.commands.execute<MoveProductCommand, void>(
      new MoveProductCommand(id, body.categoryId),
    );
  }

  @Patch(":id/axes")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejoués, les mêmes axes ne s'écrivent pas ; un format renvoyé sans id en serait un second, et le libellé en double est refusé (400)",
  )
  async declareAxes(
    @Param("id") id: string,
    @Body(new ZodBody(declareProductAxesSchema)) body: DeclareProductAxesBody,
  ): Promise<void> {
    await this.commands.execute<DeclareProductAxesCommand, void>(
      new DeclareProductAxesCommand(id, body),
    );
  }

  /** `null` efface ; la référence fournisseur, elle, est par déclinaison. */
  @Patch(":id/production-reference")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, la même référence de modèle ne s'écrit pas")
  async setProductionReference(
    @Param("id") id: string,
    @Body(new ZodBody(setProductionReferenceSchema)) body: SetProductionReferenceBody,
  ): Promise<void> {
    const input = body.productionReference;
    await this.commands.execute<SetProductionReferenceCommand, void>(
      new SetProductionReferenceCommand(
        id,
        input === null ? null : { reference: input.reference, workshop: input.workshop ?? null },
      ),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver un produit archivé ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveProductCommand, void>(new ArchiveProductCommand(id));
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : restaurer un produit qui n'est pas archivé ne fait rien")
  async restore(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RestoreProductCommand, void>(new RestoreProductCommand(id));
  }

  @Post(":id/delete")
  @HttpCode(204)
  @Idempotent(
    "par état : rejouée, le produit supprimé n'existe plus pour aucun geste (404), rien ne s'écrit",
  )
  async remove(@Param("id") id: string): Promise<void> {
    await this.commands.execute<DeleteProductCommand, void>(new DeleteProductCommand(id));
  }
}
