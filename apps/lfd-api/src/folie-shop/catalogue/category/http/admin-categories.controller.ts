import type { FolieShopCategoryNode, FolieShopCategoryView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import {
  listedStatusQuerySchema,
  type ListedStatusQuery,
} from "../../shared/http/reference-payloads.js";
import { ArchiveCategoryCommand } from "../application/archive-category.js";
import { ChangeCategorySlugCommand } from "../application/change-category-slug.js";
import { ChangeCategoryTemplateCommand } from "../application/change-category-template.js";
import { DeclareCategoryCommand } from "../application/declare-category.js";
import { DeleteCategoryCommand } from "../application/delete-category.js";
import { GetCategoryQuery } from "../application/get-category.js";
import { ListCategoriesQuery } from "../application/list-categories.js";
import { MoveCategoryCommand } from "../application/move-category.js";
import { RenameCategoryCommand } from "../application/rename-category.js";
import { RestoreCategoryCommand } from "../application/restore-category.js";
import { SetCategoryRankCommand } from "../application/set-category-rank.js";
import { SetCategorySeoCommand } from "../application/set-category-seo.js";
import type { CategoryNode, CategoryView } from "../domain/ports/category.reader.js";
import {
  changeCategorySlugSchema,
  changeCategoryTemplateSchema,
  declareCategorySchema,
  moveCategorySchema,
  renameCategorySchema,
  setCategoryRankSchema,
  setCategorySeoSchema,
  type ChangeCategorySlugBody,
  type ChangeCategoryTemplateBody,
  type DeclareCategoryBody,
  type MoveCategoryBody,
  type RenameCategoryBody,
  type SetCategoryRankBody,
  type SetCategorySeoBody,
} from "./category-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les catégories de la Folie Shop** — l'arbre, une catégorie, et ses gestes :
 * déclarer, renommer, changer le gabarit, déplacer, ranger, changer
 * l'adresse, poser les textes pour les moteurs de recherche, archiver,
 * restaurer, supprimer depuis l'archive (`plan-catalogue.md`, § 5.3, § 5.7, § 5.9).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/categories`.
 */
@Controller("admin/categories")
@AdminSurface("folie_shop_catalogue")
export class AdminCategoriesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** L'arbre des catégories en service (`?status=active`, par défaut) ou archivées. */
  @Get()
  @AgentRead("L'arbre des catégories de la Folie Shop")
  list(
    @Query(new ZodQuery(listedStatusQuerySchema)) query: ListedStatusQuery,
  ): Promise<readonly FolieShopCategoryNode[]> {
    return this.queries.execute<ListCategoriesQuery, readonly CategoryNode[]>(
      new ListCategoriesQuery(query.status),
    );
  }

  /** Une catégorie ; 404 si elle n'existe pas ou a été supprimée. */
  @Get(":id")
  @AgentRead("Une catégorie de la Folie Shop")
  one(@Param("id") id: string): Promise<FolieShopCategoryView> {
    return this.queries.execute<GetCategoryQuery, CategoryView>(new GetCategoryQuery(id));
  }

  @Post()
  async declare(
    @Body(new ZodBody(declareCategorySchema)) body: DeclareCategoryBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DeclareCategoryCommand, string>(
      new DeclareCategoryCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id/name")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, le même nom laisse la catégorie telle quelle et ne journalise rien",
  )
  async rename(
    @Param("id") id: string,
    @Body(new ZodBody(renameCategorySchema)) body: RenameCategoryBody,
  ): Promise<void> {
    await this.commands.execute<RenameCategoryCommand, void>(
      new RenameCategoryCommand(id, body.name),
    );
  }

  @Patch(":id/template")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejoué, le même gabarit laisse la catégorie telle quelle et ne journalise rien",
  )
  async changeTemplate(
    @Param("id") id: string,
    @Body(new ZodBody(changeCategoryTemplateSchema)) body: ChangeCategoryTemplateBody,
  ): Promise<void> {
    await this.commands.execute<ChangeCategoryTemplateCommand, void>(
      new ChangeCategoryTemplateCommand(id, body.template),
    );
  }

  @Patch(":id/parent")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejoué, le même parent laisse la catégorie à sa place et ne journalise rien",
  )
  async move(
    @Param("id") id: string,
    @Body(new ZodBody(moveCategorySchema)) body: MoveCategoryBody,
  ): Promise<void> {
    await this.commands.execute<MoveCategoryCommand, void>(
      new MoveCategoryCommand(id, body.parentId),
    );
  }

  @Patch(":id/rank")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejoué, le même rang ne s'écrit pas et ne journalise rien")
  async setRank(
    @Param("id") id: string,
    @Body(new ZodBody(setCategoryRankSchema)) body: SetCategoryRankBody,
  ): Promise<void> {
    await this.commands.execute<SetCategoryRankCommand, void>(
      new SetCategoryRankCommand(id, body.rank),
    );
  }

  @Patch(":id/slug")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, la même adresse est déjà la courante et ne s'écrit pas ; l'ancienne reste dans l'historique",
  )
  async changeSlug(
    @Param("id") id: string,
    @Body(new ZodBody(changeCategorySlugSchema)) body: ChangeCategorySlugBody,
  ): Promise<void> {
    await this.commands.execute<ChangeCategorySlugCommand, void>(
      new ChangeCategorySlugCommand(id, body.slug),
    );
  }

  @Patch(":id/seo")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejoués, les mêmes textes ne s'écrivent pas")
  async setSeo(
    @Param("id") id: string,
    @Body(new ZodBody(setCategorySeoSchema)) body: SetCategorySeoBody,
  ): Promise<void> {
    await this.commands.execute<SetCategorySeoCommand, void>(
      new SetCategorySeoCommand(id, body.title, body.description),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver une catégorie archivée ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveCategoryCommand, void>(new ArchiveCategoryCommand(id));
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : restaurer une catégorie en service ne fait rien")
  async restore(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RestoreCategoryCommand, void>(new RestoreCategoryCommand(id));
  }

  @Post(":id/delete")
  @HttpCode(204)
  @Idempotent(
    "par état : rejouée, la catégorie supprimée n'existe plus pour aucun geste (404), rien ne s'écrit",
  )
  async remove(@Param("id") id: string): Promise<void> {
    await this.commands.execute<DeleteCategoryCommand, void>(new DeleteCategoryCommand(id));
  }
}
