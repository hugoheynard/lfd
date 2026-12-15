import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import type {
  StockPostingLine,
  StockPostingSource,
} from "../../ledger/domain/stock-posting-line.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import {
  describeHolder,
  type StockReservation,
  type StockReservationHolder,
} from "../domain/entities/stock-reservation.js";
import {
  NoLiveReservationError,
  ReservationNotLiveError,
} from "../domain/errors/reservation-errors.js";
import { StockPostings } from "../domain/ports/stock-postings.js";
import { StockReservationRepository } from "../domain/ports/stock-reservation.repository.js";
import { assertLinesCoverReservations } from "../domain/services/reservation-coverage.js";
import { locationNames } from "./reservation-support.js";

export class ConsumeStockReservationsCommand {
  constructor(
    readonly holder: StockReservationHolder,
    /** Ce qui fait sortir les pièces : la commande expédiée, le transfert parti. */
    readonly source: StockPostingSource,
    /** Les sorties, adresse par adresse, choisies au prélèvement. */
    readonly lines: readonly StockPostingLine[],
  ) {}
}

/**
 * **Consommer les réservations d'un détenteur** (`plan-stock.md`, § 5.4) :
 * elles passent à `consumed`, le réservé baisse, et les pièces sortent par la
 * porte unique du registre — dans une seule transaction.
 *
 * Toutes les réservations vivantes du détenteur partent ensemble, et les
 * sorties disent exactement leurs quantités. Une réservation que le cron ou
 * une relâche a terminée entre-temps fait refuser tout le geste : la commande
 * le sait, et rien ne sort.
 *
 * L'ordre des verrous est celui de toute écriture au stock : la valeur des
 * articles d'abord, dans l'ordre des SKU, puis les réservations et le
 * réservé, puis le registre et les soldes. Prendre le réservé avant la valeur
 * croiserait une écriture au stock qui tient la valeur et attend le solde.
 *
 * @throws {NoLiveReservationError} le détenteur n'a plus rien de vivant.
 * @throws {ReservationMismatchError} les sorties ne disent pas ce qui est réservé.
 * @throws {ReservationNotLiveError} une transition concurrente a gagné.
 * @throws {StockShortageError} une adresse n'a pas les pièces choisies.
 *
 * @sans-journal la réservation et le registre SONT la trace : datés, signés,
 * jamais réécrits.
 */
@CommandHandler(ConsumeStockReservationsCommand)
export class ConsumeStockReservationsHandler implements ICommandHandler<
  ConsumeStockReservationsCommand,
  void
> {
  constructor(
    private readonly reservations: StockReservationRepository,
    private readonly locations: StockLocationRepository,
    private readonly values: StockValues,
    private readonly postings: StockPostings,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: ConsumeStockReservationsCommand): Promise<void> {
    const holder = describeHolder(command.holder);
    await this.uow.run(async () => {
      const live = await this.reservations.liveOf(command.holder);
      if (live.length === 0) {
        throw new NoLiveReservationError(holder);
      }
      const nameOf = await locationNames(this.locations, [
        ...live.map((reservation) => reservation.locationId),
        ...command.lines.flatMap((line) =>
          line.kind === "move" ? [line.from.locationId] : [line.place.locationId],
        ),
      ]);
      assertLinesCoverReservations(live, command.lines, nameOf);
      await this.values.lockMany(
        [...new Set(live.map((reservation) => reservation.itemRef))].sort(compareCodes),
      );
      await this.consumeAll(live, holder);
      await this.postings.post(command.source, command.lines);
    });
  }

  private async consumeAll(live: readonly StockReservation[], holder: string): Promise<void> {
    const now = this.clock.now();
    for (const reservation of live) {
      reservation.consume(now);
      if (!(await this.reservations.settle(reservation))) {
        const current = await this.reservations.load(reservation.id);
        throw new ReservationNotLiveError(reservation.itemRef, holder, current?.state ?? "expired");
      }
    }
  }
}
