import { Body, Controller, HttpCode, Param, Post, UseInterceptors } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../../ticketing/channels/index.js";
import { transitionSchema, type TransitionBody } from "../../shared/http/programme-payloads.js";
import { ArchiveEventCommand } from "../application/archive-event.js";
import { CancelEventCommand } from "../application/cancel-event.js";
import { PauseEventCommand } from "../application/pause-event.js";
import { PublishEventsCommand } from "../application/publish-events.js";
import { RestoreEventCommand } from "../application/restore-event.js";
import { ResumeEventCommand } from "../application/resume-event.js";
import { WithdrawEventCommand } from "../application/withdraw-event.js";
import {
  cancelEventSchema,
  publishEventsSchema,
  type CancelEventBody,
  type PublishEventsBody,
} from "./event-payloads.js";

/** L'état des événements : une adresse par passage, sous `/folie-event/admin/events`. */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminEventLifecycleController {
  constructor(private readonly commands: CommandBus) {}

  /** Plusieurs d'un coup, tout ou rien. */
  @Post("publish")
  @HttpCode(204)
  @Idempotent("pose un état : ceux qui sont déjà publiés ne s'écrivent pas")
  async publishAll(
    @Body(new ZodBody(publishEventsSchema)) body: PublishEventsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<PublishEventsCommand, void>(
      new PublishEventsCommand(body.events, staffUserId),
    );
  }

  @Post(":id/publish")
  @HttpCode(204)
  @Idempotent("pose un état : déjà publié, rien ne s'écrit")
  async publish(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<PublishEventsCommand, void>(
      new PublishEventsCommand([{ id, version: body.version }], staffUserId),
    );
  }

  @Post(":id/withdraw")
  @HttpCode(204)
  @Idempotent("pose un état : déjà en brouillon, rien ne s'écrit")
  async withdraw(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<WithdrawEventCommand, void>(
      new WithdrawEventCommand(id, body.version, staffUserId),
    );
  }

  @Post(":id/pause")
  @HttpCode(204)
  @Idempotent("pose un état : déjà suspendu, rien ne s'écrit")
  async pause(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<PauseEventCommand, void>(
      new PauseEventCommand(id, body.version, staffUserId),
    );
  }

  @Post(":id/resume")
  @HttpCode(204)
  @Idempotent("pose un état : déjà en ligne, rien ne s'écrit")
  async resume(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ResumeEventCommand, void>(
      new ResumeEventCommand(id, body.version, staffUserId),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : déjà archivé, rien ne s'écrit")
  async archive(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveEventCommand, void>(
      new ArchiveEventCommand(id, body.version, staffUserId),
    );
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : déjà en brouillon, rien ne s'écrit")
  async restore(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RestoreEventCommand, void>(
      new RestoreEventCommand(id, body.version, staffUserId),
    );
  }

  @Post(":id/cancel")
  @HttpCode(204)
  @Idempotent("pose un état : déjà annulé pour ce motif, rien ne s'écrit")
  async cancel(
    @Param("id") id: string,
    @Body(new ZodBody(cancelEventSchema)) body: CancelEventBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<CancelEventCommand, void>(
      new CancelEventCommand(id, body.reason, body.version, staffUserId),
    );
  }
}
