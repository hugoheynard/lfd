import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import {
  SendRemindersCommand,
  type FolieEventReminderSweepReport,
} from "../application/send-reminders.js";

/**
 * **Le rappel de la veille** (`plan-e2.md`, § 8.3). La même porte
 * machine-à-machine que `admin/orders/settlement-reminders` : le
 * `RecomputeGuard` et son jeton, présentés par le Worker sur le cron horaire
 * (`container/worker.ts`).
 *
 * Monté sous `/folie-event` : `/folie-event/admin/reminders/sweep`.
 */
@Controller("admin/reminders/sweep")
@Public()
@UseGuards(RecomputeGuard)
export class ReminderSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "balayage appelé par la machine sous RecomputeGuard : `reminded_at` se pose conditionnellement (WHERE reminded_at IS NULL), une inscription n'est rappelée qu'une fois, et l'e-mail a sa clé `fe.reminder:<inscription>`",
  )
  @HttpCode(200)
  sweep(): Promise<FolieEventReminderSweepReport> {
    return this.commands.execute<SendRemindersCommand, FolieEventReminderSweepReport>(
      new SendRemindersCommand(),
    );
  }
}
