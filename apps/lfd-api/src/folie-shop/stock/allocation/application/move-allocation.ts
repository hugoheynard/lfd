import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockOnHandReader } from "../../channels/stock-on-hand.reader.js";
import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes, StockPosting } from "../../ledger/domain/services/stock-posting.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { expireDueAt } from "../../reservation/application/reservation-support.js";
import { StockUnavailableError } from "../../reservation/domain/errors/reservation-errors.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import {
  STOCK_GESTURE_FACTS,
  STOCK_LOCATION_SUBJECT,
} from "../../shared/domain/stock-gesture-facts.js";
import {
  allocationPosting,
  allocationRoute,
  type AllocationDirection,
  type AllocationLine,
} from "../domain/services/stock-allocation.js";

export interface MoveAllocationPayload {
  readonly onlineLocationId: string;
  readonly direction: AllocationDirection;
  readonly lines: readonly AllocationLine[];
}

export class MoveAllocationCommand {
  constructor(
    readonly payload: MoveAllocationPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Beaucoup de SKU et d'adresses en un geste : la transaction grandit avec lui. */
const ALLOCATION_TIMEOUT_MS = 30_000;

/**
 * **Alloue ou désalloue** des pièces entre un entrepôt et l'en-ligne qu'il
 * héberge (`plan-stock.md`, § 5.1) : immédiat, et rien ne bouge sur
 * l'étagère. Le registre et le fait du journal en sont la trace ; l'id rendu
 * est la source de ses mouvements.
 *
 * L'ordre des verrous est celui de toute écriture au stock : la valeur des
 * articles, dans l'ordre des SKU, puis les soldes. Les réservations échues
 * sont relâchées avant le refus, pour que le disponible affiché soit celui
 * que le geste accepte.
 *
 * @throws {StockUnavailableError} un SKU dépasse le disponible d'où il part.
 */
@CommandHandler(MoveAllocationCommand)
export class MoveAllocationHandler implements ICommandHandler<MoveAllocationCommand, string> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly reservations: StockReservationRepository,
    private readonly values: StockValues,
    private readonly onHand: StockOnHandReader,
    private readonly postings: StockPostings,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: MoveAllocationCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.stock-allocation.move",
        subject: intentSubject("folie-shop-stock-allocation", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(() => this.move(command.payload, seal), {
          timeoutMs: ALLOCATION_TIMEOUT_MS,
        }),
    );
  }

  private async move(
    { onlineLocationId, direction, lines }: MoveAllocationPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const online = await requireLocation(this.locations, onlineLocationId);
    const route = allocationRoute(online, direction);
    const posting = StockPosting.of(allocationPosting(route, lines));
    await this.assertAvailable(route.from, posting);
    const id = this.ids.next();
    await this.postings.post({ type: "allocation", id }, posting.lines);
    await this.journal.append({
      type:
        direction === "allocate" ? STOCK_GESTURE_FACTS.allocated : STOCK_GESTURE_FACTS.deallocated,
      subjectType: STOCK_LOCATION_SUBJECT,
      subjectId: online.id,
      payload: {
        subjectLabel: online.name,
        warehouseId: online.hostedInId,
        movementSourceId: id,
        lines: lines.map(({ binId, sku, quantity }) => ({ binId, sku, quantity })),
      },
    });
    await seal(id);
    return id;
  }

  /**
   * Le disponible d'où partent les pièces couvre chaque SKU. La ligne du solde
   * refuse en dernier, si une réservation se pose entre-temps.
   */
  private async assertAvailable(locationId: string, posting: StockPosting): Promise<void> {
    await this.values.lockMany(posting.itemRefs);
    const now = this.clock.now();
    for (const itemRef of posting.itemRefs) {
      await expireDueAt(this.reservations, { locationId, itemRef, lotRef: NO_LOT }, now);
    }
    const held = await this.onHand.onHandOf(posting.itemRefs);
    for (const sku of [...posting.itemRefs].sort(compareCodes)) {
      const here = held.get(sku)?.find((stock) => stock.locationId === locationId);
      const asked = posting.lines
        .filter((line) => line.itemRef === sku)
        .reduce((sum, line) => sum + line.quantity, 0);
      if (asked > (here?.available ?? 0)) {
        const source = await requireLocation(this.locations, locationId);
        throw new StockUnavailableError(sku, source.name, here?.available ?? 0);
      }
    }
  }
}
