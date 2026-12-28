import { Controller, HttpCode, Post, UseGuards, UseInterceptors } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import {
  DeliverEventMessagesCommand,
  type EventMessageDeliveryReport,
} from "../application/deliver-event-messages.js";

/**
 * **L'envoi des messages aux inscrits**, par tranches. La même porte
 * machine-à-machine que `admin/outbox/sweep` : le `RecomputeGuard` et son jeton,
 * présentés par le Worker sur le cron de rafraîchissement (`container/worker.ts`).
 *
 * Monté sous `/folie-event` : `/folie-event/admin/messages/sweep`.
 */
@Controller("admin/messages/sweep")
@Public()
@UseGuards(RecomputeGuard)
@UseInterceptors(TicketingKeysMissingInterceptor)
export class MessageSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "balayage appelé par la machine sous RecomputeGuard : chaque adresse servie est écrite avec son e-mail, sous le verrou du message, et n'est plus à servir",
  )
  @HttpCode(200)
  sweep(): Promise<EventMessageDeliveryReport> {
    return this.commands.execute<DeliverEventMessagesCommand, EventMessageDeliveryReport>(
      new DeliverEventMessagesCommand(),
    );
  }
}
