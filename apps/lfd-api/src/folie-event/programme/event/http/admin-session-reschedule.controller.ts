import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../../ticketing/channels/index.js";
import { RescheduleSessionCommand } from "../application/reschedule-session.js";
import { rescheduleSessionSchema, type RescheduleSessionBody } from "./reschedule-payloads.js";

/**
 * **Reporter une séance** (`plan-e5.md`, § 6.3 et § 7), sous
 * `/folie-event/admin/events` et le droit du programme : il sait ce qu'est
 * une séance. L'argent ne part pas ici — les demandes de remboursement
 * qui suivent le report se valident sous `folie_event_refunds`.
 */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminSessionRescheduleController {
  constructor(private readonly commands: CommandBus) {}

  /** L'événement suspendu : la séance archivée, la nouvelle écrite, les billets réémis. */
  @Post(":id/sessions/:sessionId/reschedule")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("pose un état : la séance déjà reportée ne se reporte pas deux fois")
  async reschedule(
    @Param("id") id: string,
    @Param("sessionId") sessionId: string,
    @Body(new ZodBody(rescheduleSessionSchema)) body: RescheduleSessionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RescheduleSessionCommand, void>(
      new RescheduleSessionCommand(
        id,
        sessionId,
        body.session,
        body.venueId,
        body.version,
        staffUserId,
      ),
    );
  }
}
