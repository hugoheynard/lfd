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
import { CancelPaidEventCommand } from "../application/cancel-paid-event.js";
import { cancelPaidEventSchema, type CancelPaidEventBody } from "./paid-cancellation-payloads.js";

/**
 * **Annuler une soirée payante** (`plan-e5.md`, § 6.4 et § 7), sous
 * `/folie-event/admin/events` : le droit `folie_event_refunds`, celui par
 * lequel seul l'argent part — l'annulation sans argent reste sous
 * `folie_event_programme` (`POST :id/cancel`).
 */
@Controller("admin/events")
@AdminSurface("folie_event_refunds")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminPaidCancellationController {
  constructor(private readonly commands: CommandBus) {}

  /** Après l'aperçu (`GET :id/cancellation-preview`) : la décision, que l'exécuteur mène au bout. */
  @Post(":id/paid-cancellation")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("pose un état : déjà annulé pour ce motif, rien ne s'écrit, aucune décision de plus")
  async cancel(
    @Param("id") id: string,
    @Body(new ZodBody(cancelPaidEventSchema)) body: CancelPaidEventBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    const { reason, version, purchases, amountCents } = body;
    await this.commands.execute<CancelPaidEventCommand, void>(
      new CancelPaidEventCommand(id, reason, version, { purchases, amountCents }, staffUserId),
    );
  }
}
