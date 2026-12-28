import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import {
  SweepExpiredSelectionsCommand,
  type FolieEventSelectionSweepReport,
} from "../application/sweep-expired-selections.js";

/**
 * **Le balayage des sélections échues** (`plan-e4.md`, § 5.2). La même porte
 * machine-à-machine que `admin/outbox/sweep` — le `RecomputeGuard` et son
 * jeton, présentés par le Worker sur le cron `*\/5` de rafraîchissement
 * (`container/worker.ts`).
 *
 * Monté sous `/folie-event` : `/folie-event/admin/selections/sweep`.
 */
@Controller("admin/selections/sweep")
@Public()
@UseGuards(RecomputeGuard)
export class SelectionSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "balayage appelé par la machine sous RecomputeGuard, état relu : seule une sélection ouverte et échue passe expired, sous son verrou, et seule une garde encore held rend ses places",
  )
  @HttpCode(200)
  sweep(): Promise<FolieEventSelectionSweepReport> {
    return this.commands.execute<SweepExpiredSelectionsCommand, FolieEventSelectionSweepReport>(
      new SweepExpiredSelectionsCommand(),
    );
  }
}
