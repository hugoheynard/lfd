import { Body, Controller, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SetEventSibilCommand } from "../application/set-event-sibil.js";
import { sibilSchema, type SibilBody } from "./event-declaration-payloads.js";

/**
 * Ce qu'un événement déclare hors de la maison : aujourd'hui, s'il relève de
 * SIBIL (`plan-e5.md`, § 12.2 q14). Adresse : `/folie-event/admin/events`.
 */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
export class AdminEventDeclarationsController {
  constructor(private readonly commands: CommandBus) {}

  /** L'événement relève-t-il de la déclaration de billetterie au ministère de la Culture ? */
  @Put(":id/sibil")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, le même réglage ne s'écrit ni ne se journalise")
  async setSibil(
    @Param("id") id: string,
    @Body(new ZodBody(sibilSchema)) body: SibilBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetEventSibilCommand, void>(
      new SetEventSibilCommand(id, body.reportsToSibil, body.version, staffUserId),
    );
  }
}
