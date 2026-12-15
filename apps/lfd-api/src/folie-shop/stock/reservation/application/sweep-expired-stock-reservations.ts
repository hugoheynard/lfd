import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { DueStockReservations } from "../domain/ports/due-stock-reservations.js";
import { StockReservationRepository } from "../domain/ports/stock-reservation.repository.js";

/** Au plus autant de réservations par passage : le suivant, cinq minutes après, reprend le reste. */
export const RESERVATION_SWEEP_BATCH = 500;

/** Ce qu'un passage du balayage a fait expirer — celles qu'un autre geste a terminées avant lui n'y sont pas. */
export interface StockReservationSweepReport {
  readonly expired: number;
}

export class SweepExpiredStockReservationsCommand {}

/**
 * **Le balayage des réservations échues** (`plan-stock.md`, § 5.4), appelé
 * par le cron de cinq minutes du Worker : chaque réservation `live` dont
 * l'échéance est passée expire, **une par une**, chacune dans sa transaction
 * et par sa transition conditionnelle. Une consommation ou une relâche qui
 * la croise gagne ou perd sur la ligne, et le réservé ne baisse qu'une fois.
 *
 * Idempotent : un passage rejoué ne trouve que ce qui est encore vivant.
 *
 * @sans-journal la réservation EST sa trace : son état et l'instant de sa fin
 * restent écrits.
 */
@CommandHandler(SweepExpiredStockReservationsCommand)
export class SweepExpiredStockReservationsHandler implements ICommandHandler<
  SweepExpiredStockReservationsCommand,
  StockReservationSweepReport
> {
  constructor(
    private readonly due: DueStockReservations,
    private readonly reservations: StockReservationRepository,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<StockReservationSweepReport> {
    const now = this.clock.now();
    let expired = 0;
    for (const id of await this.due.list(now, RESERVATION_SWEEP_BATCH)) {
      if (await this.uow.run(() => this.expireOne(id, now))) {
        expired += 1;
      }
    }
    return { expired };
  }

  private async expireOne(id: string, now: Date): Promise<boolean> {
    const reservation = await this.reservations.load(id);
    if (reservation === null || reservation.state !== "live" || !reservation.isDue(now)) {
      return false;
    }
    reservation.expire(now);
    return this.reservations.settle(reservation);
  }
}
