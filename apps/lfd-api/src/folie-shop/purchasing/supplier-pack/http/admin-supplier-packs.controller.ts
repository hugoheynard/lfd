import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveSupplierPackCommand } from "../application/archive-supplier-pack.js";
import { DeclareSupplierPackCommand } from "../application/declare-supplier-pack.js";
import { GetSupplierPackQuery } from "../application/get-supplier-pack.js";
import { ListSupplierPacksQuery } from "../application/list-supplier-packs.js";
import type { SupplierPackView } from "../domain/ports/supplier-pack.reader.js";
import {
  declareSupplierPackSchema,
  supplierPacksQuerySchema,
  type DeclareSupplierPackBody,
  type SupplierPacksQuery,
} from "./supplier-pack-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

interface Created {
  readonly id: string;
}

/**
 * **Les cartons fournisseur de la Folie Shop** — lister ceux d'un
 * fournisseur, lire, déclarer, archiver (`plan-stock.md`, § 4.2). Un carton
 * ne se modifie pas : un autre contenu est un autre carton.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/supplier-packs`.
 * Le droit est `folie_shop_purchasing`.
 */
@Controller("admin/purchasing/supplier-packs")
@AdminSurface("folie_shop_purchasing")
export class AdminSupplierPacksController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les cartons d'un fournisseur (`?supplierId=`), en service par défaut. */
  @Get()
  @AgentRead("Les cartons d'un fournisseur de la Folie Shop")
  list(
    @Query(new ZodQuery(supplierPacksQuerySchema)) query: SupplierPacksQuery,
  ): Promise<readonly SupplierPackView[]> {
    return this.queries.execute<ListSupplierPacksQuery, readonly SupplierPackView[]>(
      new ListSupplierPacksQuery(query.supplierId, query.status),
    );
  }

  /** Un carton et son contenu ; 404 s'il n'existe pas. */
  @Get(":id")
  @AgentRead("Un carton fournisseur de la Folie Shop et son contenu")
  one(@Param("id") id: string): Promise<SupplierPackView> {
    return this.queries.execute<GetSupplierPackQuery, SupplierPackView>(
      new GetSupplierPackQuery(id),
    );
  }

  @Post()
  async declare(
    @Body(new ZodBody(declareSupplierPackSchema)) body: DeclareSupplierPackBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<Created> {
    const id = await this.commands.execute<DeclareSupplierPackCommand, string>(
      new DeclareSupplierPackCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver un carton archivé ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveSupplierPackCommand, void>(
      new ArchiveSupplierPackCommand(id),
    );
  }
}
