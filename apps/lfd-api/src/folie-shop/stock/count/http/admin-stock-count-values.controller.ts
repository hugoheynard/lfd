import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ApproveStockCountCommand } from "../application/approve-stock-count.js";
import {
  GetStockCountValueQuery,
  type NamedCountValueView,
} from "../application/get-stock-count-value.js";
import { SendBackStockCountCommand } from "../application/send-back-stock-count.js";
import { sendBackSchema, type SendBackBody } from "./count-payloads.js";

/** Les millicentimes en texte, exacts au-delà de 2⁵³. */
export interface CountValueBody extends Omit<NamedCountValueView, "gaps" | "absoluteMillicents"> {
  readonly gaps: readonly (Omit<NamedCountValueView["gaps"][number], "valueMillicents"> & {
    readonly valueMillicents: string;
  })[];
  readonly absoluteMillicents: string;
}

/**
 * **La valeur d'un inventaire, et son approbation** (`plan-stock.md`, § 5.8).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock-value/counts`. Le droit
 * est `folie_shop_stock_value` ; l'agrégat exige en plus une personne qui n'y
 * a pas touché.
 */
@Controller("admin/stock-value/counts/:id")
@AdminSurface("folie_shop_stock_value")
export class AdminStockCountValuesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("La valeur des écarts d'un inventaire de la Folie Shop")
  async one(@Param("id") id: string): Promise<CountValueBody> {
    const view = await this.queries.execute<GetStockCountValueQuery, NamedCountValueView>(
      new GetStockCountValueQuery(id),
    );
    return {
      ...view,
      gaps: view.gaps.map((gap) => ({ ...gap, valueMillicents: String(gap.valueMillicents) })),
      absoluteMillicents: String(view.absoluteMillicents),
    };
  }

  @Post("approve")
  @HttpCode(204)
  @Idempotent("un inventaire validé ne s'approuve pas deux fois : le rejeu est refusé (409)")
  async approve(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ApproveStockCountCommand, void>(
      new ApproveStockCountCommand(id, staffUserId),
    );
  }

  @Post("send-back")
  @HttpCode(204)
  @Idempotent("un inventaire au comptage ne s'y renvoie pas : le rejeu est refusé (409)")
  async sendBack(
    @Param("id") id: string,
    @Body(new ZodBody(sendBackSchema)) body: SendBackBody,
  ): Promise<void> {
    await this.commands.execute<SendBackStockCountCommand, void>(
      new SendBackStockCountCommand(id, body.reason),
    );
  }
}
