import type { SeatingSetupView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { DrawSeatingSetupCommand } from "../application/draw-setup.js";
import { ListSeatingSetupsQuery } from "../application/list-setups.js";
import { drawSetupSchema, type DrawSetupBody } from "./setup-payloads.js";

/** Les mises en place d'un espace. Adresse : `/seating/rooms/:id/setups`. */
@Controller("rooms/:id/setups")
@AdminSurface("seating_plans")
export class SeatingRoomSetupsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les mises en place d'un espace, archivées comprises, avec leurs tables")
  list(
    @Param("id") roomId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly SeatingSetupView[]> {
    return this.queries.execute<ListSeatingSetupsQuery, readonly SeatingSetupView[]>(
      new ListSeatingSetupsQuery(roomId, staffUserId),
    );
  }

  @Post()
  async draw(
    @Param("id") roomId: string,
    @Body(new ZodBody(drawSetupSchema)) drawing: DrawSetupBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DrawSeatingSetupCommand, string>(
      new DrawSeatingSetupCommand(roomId, drawing, staffUserId, intentKey),
    );
    return { id };
  }
}
