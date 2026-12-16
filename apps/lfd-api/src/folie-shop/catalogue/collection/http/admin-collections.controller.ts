import type {
  FolieShopCollectionSummaryView,
  FolieShopCollectionView,
  FolieShopCreatedView,
} from "@lfd/backoffice-contracts";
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
import { ArchiveCollectionCommand } from "../application/archive-collection.js";
import { ChangeCollectionSlugCommand } from "../application/change-collection-slug.js";
import { DeclareCollectionCommand } from "../application/declare-collection.js";
import { DeleteCollectionCommand } from "../application/delete-collection.js";
import { GetCollectionQuery } from "../application/get-collection.js";
import { ListCollectionsQuery } from "../application/list-collections.js";
import { RenameCollectionCommand } from "../application/rename-collection.js";
import { RestoreCollectionCommand } from "../application/restore-collection.js";
import { ScheduleCollectionCommand } from "../application/schedule-collection.js";
import { SetCollectionCoverCommand } from "../application/set-collection-cover.js";
import { SetCollectionSeoCommand } from "../application/set-collection-seo.js";
import type { CollectionSummaryView, CollectionView } from "../domain/ports/collection.reader.js";
import {
  changeCollectionSlugSchema,
  declareCollectionSchema,
  renameCollectionSchema,
  scheduleCollectionSchema,
  setCollectionCoverSchema,
  setCollectionSeoSchema,
  type ChangeCollectionSlugBody,
  type DeclareCollectionBody,
  type RenameCollectionBody,
  type ScheduleCollectionBody,
  type SetCollectionCoverBody,
  type SetCollectionSeoBody,
} from "./collection-payloads.js";
import { collectionSummaryView, collectionView } from "./collection-views.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les collections de la Folie Shop** — la liste, une collection, et ses
 * gestes : déclarer, renommer, changer l'adresse, programmer, poser la
 * couverture et les textes pour les moteurs de recherche, archiver,
 * restaurer, supprimer depuis l'archive (`plan-catalogue.md`, § 5.7, § 5.11).
 * Ses produits ont leur contrôleur (`AdminCollectionProductsController`).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/collections`.
 */
@Controller("admin/collections")
@AdminSurface("folie_shop_catalogue")
export class AdminCollectionsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les collections en service (`?status=active`, par défaut) ou archivées, par nom. */
  @Get()
  @AgentRead("Les collections de la Folie Shop")
  async list(
    @Query(new ZodQuery(listedStatusQuerySchema)) query: ListedStatusQuery,
  ): Promise<readonly FolieShopCollectionSummaryView[]> {
    const collections = await this.queries.execute<
      ListCollectionsQuery,
      readonly CollectionSummaryView[]
    >(new ListCollectionsQuery(query.status));
    return collections.map(collectionSummaryView);
  }

  /** Une collection et ses produits dans l'ordre ; 404 si elle n'existe pas ou a été supprimée. */
  @Get(":id")
  @AgentRead("Une collection de la Folie Shop et ses produits")
  async one(@Param("id") id: string): Promise<FolieShopCollectionView> {
    return collectionView(
      await this.queries.execute<GetCollectionQuery, CollectionView>(new GetCollectionQuery(id)),
    );
  }

  @Post()
  async declare(
    @Body(new ZodBody(declareCollectionSchema)) body: DeclareCollectionBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<FolieShopCreatedView> {
    const id = await this.commands.execute<DeclareCollectionCommand, string>(
      new DeclareCollectionCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id/name")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejoué, le même nom ne s'écrit pas et ne journalise rien")
  async rename(
    @Param("id") id: string,
    @Body(new ZodBody(renameCollectionSchema)) body: RenameCollectionBody,
  ): Promise<void> {
    await this.commands.execute<RenameCollectionCommand, void>(
      new RenameCollectionCommand(id, body.name),
    );
  }

  @Patch(":id/slug")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, la même adresse est déjà la courante et ne s'écrit pas ; l'ancienne reste dans l'historique",
  )
  async changeSlug(
    @Param("id") id: string,
    @Body(new ZodBody(changeCollectionSlugSchema)) body: ChangeCollectionSlugBody,
  ): Promise<void> {
    await this.commands.execute<ChangeCollectionSlugCommand, void>(
      new ChangeCollectionSlugCommand(id, body.slug),
    );
  }

  @Patch(":id/schedule")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, la même fenêtre ne s'écrit pas")
  async schedule(
    @Param("id") id: string,
    @Body(new ZodBody(scheduleCollectionSchema)) body: ScheduleCollectionBody,
  ): Promise<void> {
    await this.commands.execute<ScheduleCollectionCommand, void>(
      new ScheduleCollectionCommand(
        id,
        body.startsAt === null ? null : new Date(body.startsAt),
        body.endsAt === null ? null : new Date(body.endsAt),
      ),
    );
  }

  @Patch(":id/cover")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, la même couverture ne s'écrit pas")
  async setCover(
    @Param("id") id: string,
    @Body(new ZodBody(setCollectionCoverSchema)) body: SetCollectionCoverBody,
  ): Promise<void> {
    await this.commands.execute<SetCollectionCoverCommand, void>(
      new SetCollectionCoverCommand(id, body.url),
    );
  }

  @Patch(":id/seo")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejoués, les mêmes textes ne s'écrivent pas")
  async setSeo(
    @Param("id") id: string,
    @Body(new ZodBody(setCollectionSeoSchema)) body: SetCollectionSeoBody,
  ): Promise<void> {
    await this.commands.execute<SetCollectionSeoCommand, void>(
      new SetCollectionSeoCommand(id, body.title, body.description),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver une collection archivée ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveCollectionCommand, void>(new ArchiveCollectionCommand(id));
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : restaurer une collection en service ne fait rien")
  async restore(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RestoreCollectionCommand, void>(new RestoreCollectionCommand(id));
  }

  @Post(":id/delete")
  @HttpCode(204)
  @Idempotent(
    "par état : rejouée, la collection supprimée n'existe plus pour aucun geste (404), rien ne s'écrit",
  )
  async remove(@Param("id") id: string): Promise<void> {
    await this.commands.execute<DeleteCollectionCommand, void>(new DeleteCollectionCommand(id));
  }
}
