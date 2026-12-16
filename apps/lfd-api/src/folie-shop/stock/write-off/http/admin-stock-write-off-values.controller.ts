import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ApproveWriteOffCommand } from "../application/approve-write-off.js";
import {
  GetWriteOffValueQuery,
  type NamedWriteOffValueView,
} from "../application/get-write-off-value.js";
import { RejectWriteOffCommand } from "../application/reject-write-off.js";
import { rejectWriteOffSchema, type RejectWriteOffBody } from "./write-off-payloads.js";

/** Les millicentimes en texte, exacts au-delà de 2⁵³. */
export interface WriteOffValueBody extends Omit<
  NamedWriteOffValueView,
  "lines" | "totalMillicents"
> {
  readonly lines: readonly (Omit<NamedWriteOffValueView["lines"][number], "valueMillicents"> & {
    readonly valueMillicents: string;
  })[];
  readonly totalMillicents: string;
}

/**
 * **La valeur d'une perte, et sa décision** (`plan-stock.md`, § 5.8).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock-value/write-offs`. Le
 * droit est `folie_shop_stock_value` ; l'agrégat exige en plus, pour
 * approuver, une autre personne que celle qui l'a déclarée.
 */
@Controller("admin/stock-value/write-offs/:id")
@AdminSurface("folie_shop_stock_value")
export class AdminStockWriteOffValuesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("La valeur d'une perte de la Folie Shop et sa décision")
  async one(@Param("id") id: string): Promise<WriteOffValueBody> {
    const view = await this.queries.execute<GetWriteOffValueQuery, NamedWriteOffValueView>(
      new GetWriteOffValueQuery(id),
    );
    return {
      ...view,
      lines: view.lines.map((line) => ({
        ...line,
        valueMillicents: String(line.valueMillicents),
      })),
      totalMillicents: String(view.totalMillicents),
    };
  }

  @Post("approve")
  @HttpCode(204)
  @Idempotent("une perte écrite ne s'approuve pas deux fois : le rejeu est refusé (409)")
  async approve(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ApproveWriteOffCommand, void>(
      new ApproveWriteOffCommand(id, staffUserId),
    );
  }

  @Post("reject")
  @HttpCode(204)
  @Idempotent("une perte refusée ne se refuse pas deux fois : le rejeu est refusé (409)")
  async reject(
    @Param("id") id: string,
    @Body(new ZodBody(rejectWriteOffSchema)) body: RejectWriteOffBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RejectWriteOffCommand, void>(
      new RejectWriteOffCommand(id, body.reason, staffUserId),
    );
  }
}
