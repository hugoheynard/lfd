import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import {
  type StockReservationSweepReport,
  SweepExpiredStockReservationsCommand,
} from "../application/sweep-expired-stock-reservations.js";

/**
 * **Le balayage des réservations échues** (`plan-stock.md`, § 5.4) : la même
 * porte machine-à-machine que `admin/outbox/sweep` — le `RecomputeGuard` et
 * son jeton, présentés par le Worker sur le cron `*\/5` de rafraîchissement
 * (`container/worker.ts`).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/reservations/sweep`.
 */
@Controller("admin/stock/reservations/sweep")
@Public()
@UseGuards(RecomputeGuard)
export class StockReservationSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "balayage appelé par la machine sous RecomputeGuard, état relu : il ne fait expirer que les réservations encore vivantes et échues, chacune par une transition conditionnelle sur state = 'live'",
  )
  @HttpCode(200)
  sweep(): Promise<StockReservationSweepReport> {
    return this.commands.execute<SweepExpiredStockReservationsCommand, StockReservationSweepReport>(
      new SweepExpiredStockReservationsCommand(),
    );
  }
}
