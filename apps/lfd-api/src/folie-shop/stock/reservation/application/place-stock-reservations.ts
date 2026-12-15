import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import {
  StockReservation,
  type StockReservationHolder,
} from "../domain/entities/stock-reservation.js";
import { StockUnavailableError } from "../domain/errors/reservation-errors.js";
import {
  type ReservationAudience,
  StockReservationRepository,
} from "../domain/ports/stock-reservation.repository.js";
import { byReservationLockOrder, expireDueAt, locationNames } from "./reservation-support.js";

/** Une ligne à réserver : un article, à un emplacement. */
export interface ReservationRequest {
  readonly locationId: string;
  readonly itemRef: string;
  /** `NO_LOT` par défaut. */
  readonly lotRef?: string | undefined;
  readonly quantity: number;
}

export class PlaceStockReservationsCommand {
  constructor(
    readonly holder: StockReservationHolder,
    readonly lines: readonly ReservationRequest[],
    /** `null` : la réservation ne s'échoit pas (un transfert préparé). */
    readonly expiresAt: Date | null,
    readonly audience: ReservationAudience,
  ) {}
}

/**
 * **Poser des réservations** (`plan-stock.md`, § 5.4) — tout ou rien : une
 * ligne refusée annule les autres.
 *
 * Les lignes se posent dans l'ordre des SKU, pour que deux paniers croisés ne
 * s'interbloquent pas. Pour chacune, les réservations échues de la même
 * ligne de solde expirent d'abord, dans la même transaction : un disponible
 * que la lecture affiche n'est jamais refusé à cause d'un panier échu. Puis
 * le réservé monte par l'`UPDATE` conditionnel de l'adaptateur — deux paniers
 * sur la dernière pièce, le second reçoit « plus disponible ».
 *
 * Aucune route ne l'expose : la boutique et les transferts l'appellent par
 * le bus, et la durée de vie d'un panier leur appartient.
 *
 * @throws {StockLocationNotFoundError} un emplacement inconnu.
 * @throws {StockUnavailableError} une ligne dépasse le disponible.
 *
 * @sans-journal la réservation EST sa trace : datée à la pose et à sa fin,
 * jamais supprimée ni réécrite (un déclencheur le tient).
 */
@CommandHandler(PlaceStockReservationsCommand)
export class PlaceStockReservationsHandler implements ICommandHandler<
  PlaceStockReservationsCommand,
  void
> {
  constructor(
    private readonly reservations: StockReservationRepository,
    private readonly locations: StockLocationRepository,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(command: PlaceStockReservationsCommand): Promise<void> {
    const now = this.clock.now();
    const placed = command.lines
      .map((line) =>
        StockReservation.place(
          { ...line, id: this.ids.next(), holder: command.holder, expiresAt: command.expiresAt },
          now,
        ),
      )
      .sort(byReservationLockOrder);
    await this.uow.run(async () => {
      const nameOf = await locationNames(
        this.locations,
        placed.map((reservation) => reservation.locationId),
      );
      for (const reservation of placed) {
        await expireDueAt(this.reservations, reservation, now);
        const available = await this.reservations.place(reservation, command.audience);
        if (available !== null) {
          throw new StockUnavailableError(
            reservation.itemRef,
            nameOf(reservation.locationId),
            available,
          );
        }
      }
    });
  }
}
