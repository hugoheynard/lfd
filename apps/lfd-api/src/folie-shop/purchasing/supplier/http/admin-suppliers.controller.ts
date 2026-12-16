import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveSupplierCommand } from "../application/archive-supplier.js";
import { ChangeSupplierDetailsCommand } from "../application/change-supplier-details.js";
import { DeclareSupplierCommand } from "../application/declare-supplier.js";
import { GetSupplierQuery } from "../application/get-supplier.js";
import { ListSuppliersQuery } from "../application/list-suppliers.js";
import { RestoreSupplierCommand } from "../application/restore-supplier.js";
import type { SupplierView } from "../domain/ports/supplier.reader.js";
import {
  purchasingStatusQuerySchema,
  supplierDetailsSchema,
  type PurchasingStatusQuery,
  type SupplierDetailsBody,
} from "./supplier-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

interface Created {
  readonly id: string;
}

/**
 * **Les fournisseurs de la Folie Shop** — lister, lire, déclarer, corriger,
 * archiver, restaurer (`plan-stock.md`, § 4.1).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/purchasing/suppliers`.
 * Aucun prix n'y paraît : le droit est `folie_shop_purchasing`.
 */
@Controller("admin/purchasing/suppliers")
@AdminSurface("folie_shop_purchasing")
export class AdminSuppliersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les fournisseurs en service (`?status=active`, par défaut) ou archivés. */
  @Get()
  @AgentRead("Les fournisseurs de la Folie Shop")
  list(
    @Query(new ZodQuery(purchasingStatusQuerySchema)) query: PurchasingStatusQuery,
  ): Promise<readonly SupplierView[]> {
    return this.queries.execute<ListSuppliersQuery, readonly SupplierView[]>(
      new ListSuppliersQuery(query.status),
    );
  }

  /** Un fournisseur ; 404 s'il n'existe pas. */
  @Get(":id")
  @AgentRead("Un fournisseur de la Folie Shop")
  one(@Param("id") id: string): Promise<SupplierView> {
    return this.queries.execute<GetSupplierQuery, SupplierView>(new GetSupplierQuery(id));
  }

  @Post()
  async declare(
    @Body(new ZodBody(supplierDetailsSchema)) body: SupplierDetailsBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<Created> {
    const id = await this.commands.execute<DeclareSupplierCommand, string>(
      new DeclareSupplierCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id")
  @HttpCode(204)
  @Idempotent("pose un état : les mêmes valeurs renvoyées ne s'écrivent pas")
  async changeDetails(
    @Param("id") id: string,
    @Body(new ZodBody(supplierDetailsSchema)) body: SupplierDetailsBody,
  ): Promise<void> {
    await this.commands.execute<ChangeSupplierDetailsCommand, void>(
      new ChangeSupplierDetailsCommand(id, body),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver un fournisseur archivé ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveSupplierCommand, void>(new ArchiveSupplierCommand(id));
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : restaurer un fournisseur en service ne fait rien")
  async restore(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RestoreSupplierCommand, void>(new RestoreSupplierCommand(id));
  }
}
