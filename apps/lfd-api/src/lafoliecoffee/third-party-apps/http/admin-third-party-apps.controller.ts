import {
  thirdPartyAppNamePayloadSchema,
  thirdPartyAppsQuerySchema,
  type ThirdPartyAppCreatedView,
  type ThirdPartyAppNamePayload,
  type ThirdPartyAppsQuery,
  type ThirdPartyAppsView,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import {
  AdminSurface,
  RequireAnyPermission,
} from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveThirdPartyAppCommand } from "../application/commands/archive-third-party-app.command.js";
import { CreateThirdPartyAppCommand } from "../application/commands/create-third-party-app.command.js";
import { RenameThirdPartyAppCommand } from "../application/commands/rename-third-party-app.command.js";
import { UnarchiveThirdPartyAppCommand } from "../application/commands/unarchive-third-party-app.command.js";
import { ListThirdPartyAppsQuery } from "../application/queries/list-third-party-apps.query.js";

/**
 * Surface **staff** de la liste des applications tierces — Réglages ›
 * Applications tierces (`commande-particulier-reglee-en-boutique.md`, § 8.2), sous
 * `lfc_order_settings` comme les autres réglages des commandes. La liste se
 * lit aussi par qui saisit au comptoir (`b2b_place_order:write`) : c'est elle
 * que la saisie propose.
 */
@Controller("admin/third-party-apps")
@AdminSurface("lfc_order_settings")
export class AdminThirdPartyAppsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Par nom ; `archived=true` : les archivées aussi. */
  @Get()
  @AgentRead("Les applications tierces qui encaissent à notre place")
  @RequireAnyPermission("lfc_order_settings:read", "b2b_place_order:write")
  list(
    @Query(new ZodQuery(thirdPartyAppsQuerySchema)) query: ThirdPartyAppsQuery,
  ): Promise<ThirdPartyAppsView> {
    return this.queries.execute<ListThirdPartyAppsQuery, ThirdPartyAppsView>(
      new ListThirdPartyAppsQuery(query.archived === "true"),
    );
  }

  /** Ajoute une application et rend son identifiant. `409` : nom déjà pris, archivées comprises. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodBody(thirdPartyAppNamePayloadSchema)) payload: ThirdPartyAppNamePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<ThirdPartyAppCreatedView> {
    const id = await this.commands.execute<CreateThirdPartyAppCommand, string>(
      new CreateThirdPartyAppCommand(payload.name, staffUserId, intentKey),
    );
    return { id };
  }

  /** Renomme une application proposée. `409` : nom pris, ou application archivée. */
  @Put(":appId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async rename(
    @Param("appId") appId: string,
    @Body(new ZodBody(thirdPartyAppNamePayloadSchema)) payload: ThirdPartyAppNamePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RenameThirdPartyAppCommand, void>(
      new RenameThirdPartyAppCommand(appId, payload.name, staffUserId, intentKey),
    );
  }

  /** Retire l'application de la saisie. `409` : déjà archivée. */
  @Post(":appId/archive")
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(
    @Param("appId") appId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveThirdPartyAppCommand, void>(
      new ArchiveThirdPartyAppCommand(appId, staffUserId, intentKey),
    );
  }

  /** La propose de nouveau à la saisie. `409` : elle n'était pas archivée. */
  @Post(":appId/unarchive")
  @HttpCode(HttpStatus.NO_CONTENT)
  async unarchive(
    @Param("appId") appId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<UnarchiveThirdPartyAppCommand, void>(
      new UnarchiveThirdPartyAppCommand(appId, staffUserId, intentKey),
    );
  }
}
