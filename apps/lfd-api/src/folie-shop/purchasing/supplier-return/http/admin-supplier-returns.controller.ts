import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CancelSupplierReturnCommand } from "../application/cancel-supplier-return.js";
import { DraftSupplierReturnCommand } from "../application/draft-supplier-return.js";
import {
  GetSupplierReturnQuery,
  type NamedSupplierReturnView,
} from "../application/get-supplier-return.js";
import { ListSupplierReturnsQuery } from "../application/list-supplier-returns.js";
import { RefuseSupplierReturnCommand } from "../application/refuse-supplier-return.js";
import { RemoveSupplierReturnLineCommand } from "../application/remove-supplier-return-line.js";
import { SetSupplierReturnLineCommand } from "../application/set-supplier-return-line.js";
import { ShipSupplierReturnCommand } from "../application/ship-supplier-return.js";
import type { SupplierReturnSummary } from "../domain/ports/supplier-return.reader.js";
import {
  draftReturnSchema,
  refuseReturnSchema,
  returnLineKeySchema,
  returnLineSchema,
  returnStatusQuerySchema,
  type DraftReturnBody,
  type RefuseReturnBody,
  type ReturnLineBody,
  type ReturnLineKeyBody,
  type ReturnStatusQuery,
} from "./supplier-return-payloads.js";

/**
 * **Les retours au fournisseur** — les préparer, les expédier, constater un
 * refus (`plan-stock.md`, § 4.8).
 *
 * Aucun montant n'y paraît : le droit est `folie_shop_purchasing`. L'avoir et
 * les valeurs sont sous `supplier-return-values`. Monté sous `/folie-shop` :
 * `/folie-shop/admin/purchasing/supplier-returns`.
 */
@Controller("admin/purchasing/supplier-returns")
@AdminSurface("folie_shop_purchasing")
export class AdminSupplierReturnsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les retours au fournisseur de la Folie Shop, par état")
  list(
    @Query(new ZodQuery(returnStatusQuerySchema)) query: ReturnStatusQuery,
  ): Promise<readonly SupplierReturnSummary[]> {
    return this.queries.execute<ListSupplierReturnsQuery, readonly SupplierReturnSummary[]>(
      new ListSupplierReturnsQuery(query.status),
    );
  }

  @Get(":id")
  @AgentRead("Un retour au fournisseur de la Folie Shop : ses pièces et leur motif, sans montant")
  one(@Param("id") id: string): Promise<NamedSupplierReturnView> {
    return this.queries.execute<GetSupplierReturnQuery, NamedSupplierReturnView>(
      new GetSupplierReturnQuery(id),
    );
  }

  @Post()
  async draft(
    @Body(new ZodBody(draftReturnSchema)) body: DraftReturnBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DraftSupplierReturnCommand, string>(
      new DraftSupplierReturnCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  /** Ce qui repart d'une adresse ; une seule ligne par article et par adresse. */
  @Put(":id/lines")
  @HttpCode(204)
  @Idempotent("pose une valeur : la même ligne renvoyée ne change rien")
  async setLine(
    @Param("id") id: string,
    @Body(new ZodBody(returnLineSchema)) body: ReturnLineBody,
  ): Promise<void> {
    await this.commands.execute<SetSupplierReturnLineCommand, void>(
      new SetSupplierReturnLineCommand(id, body),
    );
  }

  @Post(":id/lines/remove")
  @HttpCode(204)
  @Idempotent("pose un état : une ligne déjà retirée n'est plus là (404)")
  async removeLine(
    @Param("id") id: string,
    @Body(new ZodBody(returnLineKeySchema)) body: ReturnLineKeyBody,
  ): Promise<void> {
    await this.commands.execute<RemoveSupplierReturnLineCommand, void>(
      new RemoveSupplierReturnLineCommand(id, body),
    );
  }

  /** Définitif : les pièces sortent du stock. Une pièce promise ne part pas. */
  @Post(":id/ship")
  @HttpCode(204)
  @Idempotent("un retour ne part pas deux fois : le rejeu est refusé (409)")
  async ship(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ShipSupplierReturnCommand, void>(new ShipSupplierReturnCommand(id));
  }

  /** Le fournisseur ne rend rien : le retour se solde sans avoir. */
  @Post(":id/refuse")
  @HttpCode(204)
  @Idempotent("un retour ne se solde pas deux fois : le rejeu est refusé (409)")
  async refuse(
    @Param("id") id: string,
    @Body(new ZodBody(refuseReturnSchema)) body: RefuseReturnBody,
  ): Promise<void> {
    await this.commands.execute<RefuseSupplierReturnCommand, void>(
      new RefuseSupplierReturnCommand(id, body.reason),
    );
  }

  @Post(":id/cancel")
  @HttpCode(204)
  @Idempotent("pose un état : abandonner un retour abandonné ne fait rien")
  async cancel(@Param("id") id: string): Promise<void> {
    await this.commands.execute<CancelSupplierReturnCommand, void>(
      new CancelSupplierReturnCommand(id),
    );
  }
}
