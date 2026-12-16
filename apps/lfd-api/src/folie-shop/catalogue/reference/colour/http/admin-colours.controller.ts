import type { FolieShopColourView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody, ZodQuery } from "../../../../../platform/shared/http/zod-body.pipe.js";
import {
  listedStatusQuerySchema,
  type ListedStatusQuery,
} from "../../../shared/http/reference-payloads.js";
import { ArchiveColourCommand } from "../application/archive-colour.js";
import { ChangeColourHexCommand } from "../application/change-colour-hex.js";
import { DeclareColourCommand } from "../application/declare-colour.js";
import { DeleteColourCommand } from "../application/delete-colour.js";
import { GetColourQuery } from "../application/get-colour.js";
import { ListColoursQuery } from "../application/list-colours.js";
import { RenameColourCommand } from "../application/rename-colour.js";
import { RestoreColourCommand } from "../application/restore-colour.js";
import type { ColourView } from "../domain/ports/colour.reader.js";
import {
  changeColourHexSchema,
  declareColourSchema,
  renameColourSchema,
  type ChangeColourHexBody,
  type DeclareColourBody,
  type RenameColourBody,
} from "./colour-payloads.js";
import { AgentRead } from "../../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les couleurs de la Folie Shop** — lister, lire, déclarer, renommer,
 * changer la pastille, archiver, restaurer, supprimer depuis l'archive
 * (`plan-catalogue.md`, § 5.2 et § 5.7).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/colours`.
 */
@Controller("admin/colours")
@AdminSurface("folie_shop_catalogue")
export class AdminColoursController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les couleurs en service (`?status=active`, par défaut) ou archivées. */
  @Get()
  @AgentRead("Les couleurs de la Folie Shop")
  list(
    @Query(new ZodQuery(listedStatusQuerySchema)) query: ListedStatusQuery,
  ): Promise<readonly FolieShopColourView[]> {
    return this.queries.execute<ListColoursQuery, readonly ColourView[]>(
      new ListColoursQuery(query.status),
    );
  }

  /** Une couleur ; 404 si elle n'existe pas ou a été supprimée. */
  @Get(":id")
  @AgentRead("Une couleur de la Folie Shop")
  one(@Param("id") id: string): Promise<FolieShopColourView> {
    return this.queries.execute<GetColourQuery, ColourView>(new GetColourQuery(id));
  }

  @Post()
  @Idempotent(
    "par unicité : le nom d'une couleur est unique ; rejouée, la déclaration bute sur la couleur qu'elle a créée (409) avant toute écriture",
  )
  async declare(
    @Body(new ZodBody(declareColourSchema)) body: DeclareColourBody,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DeclareColourCommand, string>(
      new DeclareColourCommand(body),
    );
    return { id };
  }

  @Patch(":id/name")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, le même nom laisse la couleur telle quelle et ne journalise rien",
  )
  async rename(
    @Param("id") id: string,
    @Body(new ZodBody(renameColourSchema)) body: RenameColourBody,
  ): Promise<void> {
    await this.commands.execute<RenameColourCommand, void>(new RenameColourCommand(id, body.name));
  }

  @Patch(":id/hex")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, la même pastille laisse la couleur telle quelle et ne journalise rien",
  )
  async changeHex(
    @Param("id") id: string,
    @Body(new ZodBody(changeColourHexSchema)) body: ChangeColourHexBody,
  ): Promise<void> {
    await this.commands.execute<ChangeColourHexCommand, void>(
      new ChangeColourHexCommand(id, body.hex),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver une couleur archivée ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveColourCommand, void>(new ArchiveColourCommand(id));
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : restaurer une couleur en service ne fait rien")
  async restore(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RestoreColourCommand, void>(new RestoreColourCommand(id));
  }

  @Post(":id/delete")
  @HttpCode(204)
  @Idempotent(
    "par état : rejouée, la couleur supprimée n'existe plus pour aucun geste (404), rien ne s'écrit",
  )
  async remove(@Param("id") id: string): Promise<void> {
    await this.commands.execute<DeleteColourCommand, void>(new DeleteColourCommand(id));
  }
}
