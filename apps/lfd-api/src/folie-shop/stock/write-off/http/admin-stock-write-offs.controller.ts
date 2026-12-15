import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { DeclareWriteOffCommand } from "../application/declare-write-off.js";
import { GetWriteOffQuery } from "../application/get-write-off.js";
import { ListWriteOffsQuery } from "../application/list-write-offs.js";
import type { WriteOffDetail } from "../domain/ports/write-off.reader.js";
import {
  declareWriteOffSchema,
  statusesOf,
  writeOffStatusQuerySchema,
  type DeclareWriteOffBody,
  type WriteOffStatusQuery,
} from "./write-off-payloads.js";

/**
 * **Les pertes du stock** (`plan-stock.md`, § 5.8) : casse, vol, égarement,
 * échantillon.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/write-offs`. Des pièces,
 * aucune valeur : le droit est `folie_shop_stock`. La décision est sous
 * `/folie-shop/admin/stock-value/write-offs`.
 */
@Controller("admin/stock/write-offs")
@AdminSurface("folie_shop_stock")
export class AdminStockWriteOffsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  list(
    @Query(new ZodQuery(writeOffStatusQuerySchema)) query: WriteOffStatusQuery,
  ): Promise<readonly WriteOffDetail[]> {
    return this.queries.execute<ListWriteOffsQuery, readonly WriteOffDetail[]>(
      new ListWriteOffsQuery(statusesOf(query)),
    );
  }

  @Get(":id")
  one(@Param("id") id: string): Promise<WriteOffDetail> {
    return this.queries.execute<GetWriteOffQuery, WriteOffDetail>(new GetWriteOffQuery(id));
  }

  /** Écrite aussitôt, ou à faire approuver : relire la perte le dit. */
  @Post()
  async declare(
    @Body(new ZodBody(declareWriteOffSchema)) body: DeclareWriteOffBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DeclareWriteOffCommand, string>(
      new DeclareWriteOffCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
