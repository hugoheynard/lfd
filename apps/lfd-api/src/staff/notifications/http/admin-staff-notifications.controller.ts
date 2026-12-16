import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import type { StaffNotificationsSummary } from "@lfd/backoffice-contracts";
import { Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { MarkNotificationReadCommand } from "../application/commands/mark-notification-read.command.js";
import { GetStaffNotificationsQuery } from "../application/queries/get-staff-notifications.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * La **cloche** du back-office.
 *
 * Commune à l'équipe : une notification traitée par l'un n'a pas à rester en
 * attente chez les autres. `readBy` dit qui s'en est chargé.
 */
@Controller("admin/notifications")
@AdminSurface("staff_notifications")
export class AdminStaffNotificationsController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les notifications communes à l'équipe, la cloche du back-office")
  async summary(): Promise<StaffNotificationsSummary> {
    return this.queries.execute<GetStaffNotificationsQuery, StaffNotificationsSummary>(
      new GetStaffNotificationsQuery(),
    );
  }

  @Post("read")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "ne marque que les notifications non lues (`readAt: null` dans le where) : rejouée, rien ne s'écrit",
  )
  async readAll(@StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<MarkNotificationReadCommand, void>(
      new MarkNotificationReadCommand(null, staffUserId),
    );
  }

  @Post(":id/read")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "ne marque que si la notification n'est pas lue (`readAt: null` dans le where) : rejouée, rien ne s'écrit",
  )
  async read(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<MarkNotificationReadCommand, void>(
      new MarkNotificationReadCommand(id, staffUserId),
    );
  }
}
