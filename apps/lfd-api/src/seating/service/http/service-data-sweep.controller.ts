import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import {
  SweepServiceDataCommand,
  type SeatingServiceSweepReport,
} from "../application/sweep-service-data.js";

/**
 * **L'effacement des allergies et des célébrations** (`plan-de-table.md`, § 11),
 * derrière la porte machine de `admin/outbox/sweep` : le `RecomputeGuard` et son
 * jeton, présentés par le Worker sur le cron `*\/5` (`container/worker.ts`).
 *
 * Monté sous `/seating` : `/seating/admin/sweep`.
 */
@Controller("admin/sweep")
@Public()
@UseGuards(RecomputeGuard)
export class ServiceDataSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "effacement appelé par la machine sous RecomputeGuard, état relu : ce qui est effacé ne se retrouve plus au passage suivant",
  )
  @HttpCode(200)
  sweep(): Promise<SeatingServiceSweepReport> {
    return this.commands.execute<SweepServiceDataCommand, SeatingServiceSweepReport>(
      new SweepServiceDataCommand(),
    );
  }
}
