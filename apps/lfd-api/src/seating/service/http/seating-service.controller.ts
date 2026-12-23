import {
  hasStaffPermission,
  type SeatingServiceSheetView,
  type StaffPermission,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Delete, Get, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { HealthDataRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffPermissions, StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { EraseCelebrationCommand } from "../application/erase-celebration.js";
import { GetServiceSheetQuery } from "../application/get-service-sheet.js";
import { RecordCelebrationCommand } from "../application/record-celebration.js";
import { recordCelebrationSchema, type RecordCelebrationBody } from "./service-payloads.js";

/**
 * La fiche de service et les célébrations, sous le droit de placer. Les
 * allergies de la fiche relèvent d'un SECOND droit : sans lui, la réponse ne les
 * contient pas.
 */
@Controller("plans/:type/:id")
@AdminSurface("seating_plans")
export class SeatingServiceController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("service-sheet")
  @HealthDataRead()
  sheet(
    @Param("type") type: string,
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<SeatingServiceSheetView> {
    return this.queries.execute<GetServiceSheetQuery, SeatingServiceSheetView>(
      new GetServiceSheetQuery(
        { type, id },
        staffUserId,
        hasStaffPermission(permissions, "seating_allergies:read"),
      ),
    );
  }

  @Put("bookings/:bookingRef/celebration")
  @HttpCode(204)
  @Idempotent("pose une célébration : rejouée, la même ne s'écrit pas")
  async celebrate(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("bookingRef") bookingRef: string,
    @Body(new ZodBody(recordCelebrationSchema)) body: RecordCelebrationBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RecordCelebrationCommand, void>(
      new RecordCelebrationCommand({ subject: { type, id }, staffUserId }, bookingRef, body),
    );
  }

  @Delete("bookings/:bookingRef/celebration")
  @HttpCode(204)
  @Idempotent("efface une célébration : déjà effacée, rien ne s'écrit")
  async eraseCelebration(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("bookingRef") bookingRef: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<EraseCelebrationCommand, void>(
      new EraseCelebrationCommand({ subject: { type, id }, staffUserId }, bookingRef),
    );
  }
}
