import { Body, Controller, Delete, HttpCode, Param, ParseIntPipe, Post, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { AddSeatingSpaceCommand } from "../application/add-space.js";
import { LayOutSeatingSpaceCommand } from "../application/lay-out-space.js";
import { MoveSeatingSpaceCommand } from "../application/move-space.js";
import { RemoveSeatingSpaceCommand } from "../application/remove-space.js";
import {
  addSpaceSchema,
  layOutSpaceSchema,
  moveSpaceSchema,
  type AddSpaceBody,
  type LayOutSpaceBody,
  type MoveSpaceBody,
} from "./plan-payloads.js";

/** Les espaces posés dans un plan ; l'écran relit ensuite. */
@Controller("plans/:type/:id/spaces")
@AdminSurface("seating_plans")
export class SeatingSpacesController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @HttpCode(204)
  async add(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(addSpaceSchema)) body: AddSpaceBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<AddSeatingSpaceCommand, void>(
      new AddSeatingSpaceCommand({ subject: { type, id }, staffUserId }, body, intentKey),
    );
  }

  @Put(":number")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejoué, l'espace est déjà là et rien ne s'écrit")
  async move(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("number", ParseIntPipe) number: number,
    @Body(new ZodBody(moveSpaceSchema)) body: MoveSpaceBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<MoveSeatingSpaceCommand, void>(
      new MoveSeatingSpaceCommand({ subject: { type, id }, staffUserId }, number, body),
    );
  }

  @Put(":number/setup")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejoué, la mise en place est déjà là et rien ne s'écrit")
  async layOut(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("number", ParseIntPipe) number: number,
    @Body(new ZodBody(layOutSpaceSchema)) body: LayOutSpaceBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<LayOutSeatingSpaceCommand, void>(
      new LayOutSeatingSpaceCommand({ subject: { type, id }, staffUserId }, number, body),
    );
  }

  @Delete(":number")
  @HttpCode(204)
  @Idempotent("retire un espace : rejoué, il est inconnu et rien ne s'écrit")
  async remove(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("number", ParseIntPipe) number: number,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RemoveSeatingSpaceCommand, void>(
      new RemoveSeatingSpaceCommand({ subject: { type, id }, staffUserId }, number),
    );
  }
}
