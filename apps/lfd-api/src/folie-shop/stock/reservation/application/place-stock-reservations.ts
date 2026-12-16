import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { VirtualKitUnavailableError } from "../../kit/domain/errors/kit-errors.js";
import { piecesFor } from "../../kit/domain/services/virtual-kits.js";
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
  /** Le détenteur de CETTE ligne ; absent : celui de la commande. Deux lignes d'une commande en ligne ont chacune le leur. */
  readonly holder?: StockReservationHolder | undefined;
}

/** Une réservation à poser ; `kit` : le kit virtuel dont elle est un composant, et combien il lui en faut. */
interface DraftReservation {
  readonly reservation: StockReservation;
  readonly kit: { readonly sku: string; readonly perKit: number } | null;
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
 * Un **kit virtuel** se réserve par ses composants (§ 7.5) : une réservation
 * par composant, rangées avec les autres dans l'ordre des SKU. Le détenteur les
 * porte toutes, donc les consommer ou les relâcher suit le kit entier.
 *
 * Aucune route ne l'expose : la boutique et les transferts l'appellent par
 * le bus, et la durée de vie d'un panier leur appartient.
 *
 * @throws {StockLocationNotFoundError} un emplacement inconnu.
 * @throws {StockUnavailableError} une ligne dépasse le disponible.
 * @throws {VirtualKitUnavailableError} un composant d'un kit virtuel manque.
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
    private readonly kits: VirtualKitsReader,
  ) {}

  async execute(command: PlaceStockReservationsCommand): Promise<void> {
    const now = this.clock.now();
    await this.uow.run(async () => {
      const drafts = await this.drafts(command, now);
      const nameOf = await locationNames(
        this.locations,
        drafts.map(({ reservation }) => reservation.locationId),
      );
      for (const draft of drafts) {
        const { reservation } = draft;
        await expireDueAt(this.reservations, reservation, now);
        const available = await this.reservations.place(reservation, command.audience);
        if (available !== null) {
          throw refusal(draft, nameOf(reservation.locationId), available);
        }
      }
    });
  }

  /** Les réservations à poser, kits virtuels développés, dans l'ordre des verrous. */
  private async drafts(
    { holder, lines, expiresAt }: PlaceStockReservationsCommand,
    now: Date,
  ): Promise<readonly DraftReservation[]> {
    const kits = await this.kits.among([...new Set(lines.map(({ itemRef }) => itemRef))]);
    const draft = (line: ReservationRequest): StockReservation =>
      StockReservation.place(
        { ...line, id: this.ids.next(), holder: line.holder ?? holder, expiresAt },
        now,
      );
    return lines
      .flatMap((line): readonly DraftReservation[] => {
        // Juge la ligne telle qu'on la demande : une quantité fausse se dit du kit, pas d'un composant.
        const whole = draft(line);
        const components = kits.get(line.itemRef);
        if (components === undefined) {
          return [{ reservation: whole, kit: null }];
        }
        const { locationId, itemRef: sku, quantity: count, holder: own } = line;
        return piecesFor(components, count).map(({ sku: itemRef, quantity }) => ({
          reservation: draft({ locationId, itemRef, quantity, holder: own }),
          kit: { sku, perKit: quantity / count },
        }));
      })
      .sort((a, b) => byReservationLockOrder(a.reservation, b.reservation));
  }
}

/** Le refus d'une ligne : d'un composant, il nomme le kit et combien il en reste. */
function refusal({ reservation, kit }: DraftReservation, place: string, available: number): Error {
  const { itemRef } = reservation;
  return kit === null
    ? new StockUnavailableError(itemRef, place, available)
    : new VirtualKitUnavailableError(
        ...([kit.sku, itemRef, place] as const),
        Math.max(0, Math.floor(available / kit.perKit)),
      );
}
