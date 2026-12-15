import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { StockReservationHolder } from "../domain/entities/stock-reservation.js";
import { StockReservationRepository } from "../domain/ports/stock-reservation.repository.js";

export class ReleaseStockReservationsCommand {
  constructor(readonly holder: StockReservationHolder) {}
}

/**
 * **Relâcher les réservations d'un détenteur** (`plan-stock.md`, § 5.4) :
 * panier abandonné, transfert annulé. Chaque réservation vivante passe à
 * `released` et rend son réservé, par sa transition conditionnelle.
 *
 * Rejouée, ou croisée avec le cron, elle ne relâche que ce qui est encore
 * vivant : relâcher ce qui ne promet plus rien n'est pas une faute, et le
 * réservé ne baisse qu'une fois.
 *
 * @sans-journal la réservation EST sa trace : datée à la pose et à sa fin,
 * jamais supprimée ni réécrite.
 */
@CommandHandler(ReleaseStockReservationsCommand)
export class ReleaseStockReservationsHandler implements ICommandHandler<
  ReleaseStockReservationsCommand,
  void
> {
  constructor(
    private readonly reservations: StockReservationRepository,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: ReleaseStockReservationsCommand): Promise<void> {
    const now = this.clock.now();
    await this.uow.run(async () => {
      for (const reservation of await this.reservations.liveOf(command.holder)) {
        reservation.release(now);
        await this.reservations.settle(reservation);
      }
    });
  }
}
