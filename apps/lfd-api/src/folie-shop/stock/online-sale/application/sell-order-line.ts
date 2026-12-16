import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { PickedPieces } from "../../channels/online-sale.desk.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import type { ExitLine } from "../../ledger/domain/stock-posting-line.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { PreorderBook } from "../../preorder/domain/ports/preorder-book.js";
import {
  describeHolder,
  type StockReservation,
} from "../../reservation/domain/entities/stock-reservation.js";
import { NoLiveReservationError } from "../../reservation/domain/errors/reservation-errors.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import { OrderLineSale } from "../domain/entities/order-line-sale.js";
import { OrderLineStillPreorderedError } from "../domain/errors/online-sale-errors.js";
import { orderLineHolder } from "../domain/order-line.js";
import { OrderLineReservations } from "../domain/ports/order-line-reservations.js";
import { OrderLineSaleRepository } from "../domain/ports/order-line-sale.repository.js";
import { onlineExit, onlineSalePosting } from "../domain/services/online-sale-posting.js";

export class SellOrderLineCommand {
  constructor(
    readonly orderLineRef: string,
    /** D'où les pièces ont été prises ; `null` : le stock choisit les adresses. */
    readonly picked: readonly PickedPieces[] | null,
  ) {}
}

/**
 * **Faire partir une ligne de commande** (`plan-stock.md`, § 7.4, § 12 bis) :
 * sa réservation se consomme, et chaque article sort par un mouvement `sale`
 * qui porte la ligne en source. Une fois par ligne : rejouée, ou appelée deux
 * fois ensemble, elle ne refait rien.
 *
 * L'ordre des verrous : la valeur des articles, la ligne partie, puis les
 * réservations et les soldes. La réservation se relit après le premier, parce
 * qu'un constat a pu déplacer la ligne vers une autre source.
 *
 * @throws {NoLiveReservationError} la ligne n'a plus rien de réservé.
 * @throws {OrderLineStillPreorderedError} des pièces ne sont pas arrivées.
 *
 * @sans-journal la ligne partie et le registre SONT la trace : datés, jamais
 * réécrits.
 */
@CommandHandler(SellOrderLineCommand)
export class SellOrderLineHandler implements ICommandHandler<SellOrderLineCommand, void> {
  constructor(
    private readonly sales: OrderLineSaleRepository,
    private readonly reservations: StockReservationRepository,
    private readonly promises: OrderLineReservations,
    private readonly preorders: PreorderBook,
    private readonly locations: StockLocationRepository,
    private readonly values: StockValues,
    private readonly shelves: ShelfReader,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ orderLineRef, picked }: SellOrderLineCommand): Promise<void> {
    await this.uow.run(async () => {
      if ((await this.sales.load(orderLineRef)) !== null) {
        return;
      }
      const holder = orderLineHolder(orderLineRef);
      const foreseen = await this.reservations.liveOf(holder);
      await this.values.lockMany(skusOf(foreseen));
      const held = await this.reservations.liveOf(holder);
      const [first] = held;
      if (first === undefined) {
        // Une autre vente de la même ligne a pu passer pendant qu'on attendait.
        if ((await this.sales.load(orderLineRef)) !== null) {
          return;
        }
        await this.assertArrived(orderLineRef);
        throw new NoLiveReservationError(describeHolder(holder));
      }
      await this.assertArrived(orderLineRef);
      const sale = OrderLineSale.leave({
        ...{ orderLineRef, locationId: first.locationId, at: this.clock.now() },
        pieces: held.map(({ itemRef, quantity }) => ({ sku: itemRef, quantity })),
      });
      if (await this.sales.add(sale)) {
        const exits = picked === null ? await this.exitsOf(held) : picked.map(onlineExit);
        await this.promises.consume(orderLineRef, exits);
      }
    });
  }

  private async assertArrived(orderLineRef: string): Promise<void> {
    const waiting = await this.preorders.waitingFor(orderLineRef);
    if (waiting !== null) {
      throw new OrderLineStillPreorderedError(orderLineRef, waiting.waiting);
    }
  }

  /** Les adresses que le stock choisit, emplacement par emplacement. */
  private async exitsOf(held: readonly StockReservation[]): Promise<readonly ExitLine[]> {
    const exits: ExitLine[] = [];
    for (const locationId of new Set(held.map((reservation) => reservation.locationId))) {
      const here = held.filter((reservation) => reservation.locationId === locationId);
      const location = await requireLocation(this.locations, locationId);
      // L'en-ligne range ses pièces sur les adresses de son entrepôt.
      const book = await this.shelves.at(location.hostedInId ?? locationId, skusOf(here));
      exits.push(...onlineSalePosting(locationId, here, book));
    }
    return exits;
  }
}

function skusOf(reservations: readonly StockReservation[]): readonly string[] {
  return [...new Set(reservations.map(({ itemRef }) => itemRef))].sort(compareCodes);
}
