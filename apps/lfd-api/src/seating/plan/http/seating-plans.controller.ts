import type { SeatingPlanLookupView } from "@lfd/backoffice-contracts";
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CarrySeatingPlanCommand } from "../../carry/application/carry-plan.js";
import { tableLayoutSchema, type TableLayoutBody } from "../../shared/http/layout-payloads.js";
import { AddSeatingTableCommand } from "../application/add-table.js";
import { ChangeSeatingTableCommand } from "../application/change-table.js";
import { ConfigureSeatingPlanCommand } from "../application/configure-plan.js";
import { GetSeatingPlanQuery } from "../application/get-plan.js";
import { OpenSeatingPlanCommand } from "../application/open-plan.js";
import { RemoveSeatingTableCommand } from "../application/remove-table.js";
import {
  carryPlanSchema,
  openPlanSchema,
  planSettingsSchema,
  type CarryPlanBody,
  type OpenPlanBody,
  type PlanSettingsBody,
} from "./plan-payloads.js";

/**
 * Le plan d'un sujet et ses tables. Adresse : `/seating/plans/:type/:id`, où
 * `type` nomme l'application qui répond du sujet.
 */
@Controller("plans/:type/:id")
@AdminSurface("seating_plans")
export class SeatingPlansController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Le plan de table d'une soirée : tables, convives placés et à placer, tablées")
  one(
    @Param("type") type: string,
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<SeatingPlanLookupView> {
    return this.queries.execute<GetSeatingPlanQuery, SeatingPlanLookupView>(
      new GetSeatingPlanQuery({ type, id }, staffUserId),
    );
  }

  @Post()
  @HttpCode(204)
  async open(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(openPlanSchema)) body: OpenPlanBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<OpenSeatingPlanCommand, void>(
      new OpenSeatingPlanCommand({ type, id }, body, staffUserId, intentKey),
    );
  }

  /** Ouvre le plan en reprenant celui d'un autre sujet, parmi ceux que la lecture propose. */
  @Post("carry")
  @HttpCode(204)
  async carry(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(carryPlanSchema)) { source }: CarryPlanBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<CarrySeatingPlanCommand, void>(
      new CarrySeatingPlanCommand({ subject: { type, id }, staffUserId }, source, intentKey),
    );
  }

  @Put("settings")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejoués, les mêmes réglages ne s'écrivent pas")
  async configure(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(planSettingsSchema)) body: PlanSettingsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ConfigureSeatingPlanCommand, void>(
      new ConfigureSeatingPlanCommand({ subject: { type, id }, staffUserId }, body),
    );
  }

  @Post("tables")
  async addTable(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(tableLayoutSchema)) body: TableLayoutBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const tableId = await this.commands.execute<AddSeatingTableCommand, string>(
      new AddSeatingTableCommand({ subject: { type, id }, staffUserId }, body, intentKey),
    );
    return { id: tableId };
  }

  @Put("tables/:tableId")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouée, la même table ne s'écrit pas")
  async changeTable(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("tableId") tableId: string,
    @Body(new ZodBody(tableLayoutSchema)) body: TableLayoutBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ChangeSeatingTableCommand, void>(
      new ChangeSeatingTableCommand({ subject: { type, id }, staffUserId }, tableId, body),
    );
  }

  @Delete("tables/:tableId")
  @HttpCode(204)
  @Idempotent("retire une table : rejoué, elle est inconnue et rien ne s'écrit")
  async removeTable(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("tableId") tableId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RemoveSeatingTableCommand, void>(
      new RemoveSeatingTableCommand({ subject: { type, id }, staffUserId }, tableId),
    );
  }
}
