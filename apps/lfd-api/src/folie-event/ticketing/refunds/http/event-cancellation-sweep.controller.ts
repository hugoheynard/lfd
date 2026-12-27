import { Controller, HttpCode, Post, UseGuards, UseInterceptors } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import type { EventCancellationRefundsReport } from "../application/event-cancellation-refunds.js";
import { SweepEventCancellationRefundsCommand } from "../application/sweep-event-cancellation-refunds.js";

/**
 * **L'exécuteur des annulations de soirées** (`plan-e5.md`, § 6.4). La même
 * porte machine-à-machine que `admin/outbox/sweep` — le `RecomputeGuard` et son
 * jeton, présentés par le Worker sur le cron `*\/5` de rafraîchissement
 * (`container/worker.ts`).
 *
 * Monté sous `/folie-event` : `/folie-event/admin/event-cancellations/sweep`.
 */
@Controller("admin/event-cancellations/sweep")
@Public()
@UseGuards(RecomputeGuard)
@UseInterceptors(TicketingKeysMissingInterceptor)
export class EventCancellationSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "balayage appelé par la machine sous RecomputeGuard, état relu : une commande remboursée par l'annulation n'est plus due, et l'unicité (annulation, commande) refuse un second remboursement",
  )
  @HttpCode(200)
  sweep(): Promise<EventCancellationRefundsReport> {
    return this.commands.execute<
      SweepEventCancellationRefundsCommand,
      EventCancellationRefundsReport
    >(new SweepEventCancellationRefundsCommand());
  }
}
