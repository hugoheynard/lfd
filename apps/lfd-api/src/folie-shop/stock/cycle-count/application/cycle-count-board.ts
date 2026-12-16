import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { SalesCostReader } from "../../channels/sales-cost.reader.js";
import { inScope } from "../../count/domain/entities/count-lines.js";
import { StockDoubtRepository } from "../../doubt/domain/ports/stock-doubt.repository.js";
import { requireLocation } from "../../location/application/location-support.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import { shelfBalance, type ShelfBook } from "../../shelf/domain/shelf-book.js";
import type { ItemClass } from "../domain/entities/count-cadence.js";
import { CycleCountOutsideWarehouseError } from "../domain/errors/cycle-count-errors.js";
import { CountCadenceRepository } from "../domain/ports/count-cadence.repository.js";
import { LastCounts } from "../domain/ports/last-counts.js";
import { OpenCountScopes } from "../domain/ports/open-count-scopes.js";
import { shiftMonths } from "../domain/services/calendar-months.js";
import { dueItems, type DueItem } from "../domain/services/due-items.js";
import { itemClasses } from "../domain/services/item-classes.js";

/** Les ventes qui classent un article : un an, pour voir chaque saison une fois. */
const CLASSIFIED_MONTHS = 12;

/** Ce qu'un entrepôt a à compter aujourd'hui, en entier et dans l'ordre. */
export interface DueBoard {
  readonly warehouse: StockLocation;
  readonly items: readonly DueItem[];
}

/**
 * **L'inventaire tournant d'un entrepôt, calculé** (`plan-stock.md`, § 10.4).
 * Hors d'un handler : la liste du jour et le geste qui l'ouvre lisent la même.
 * Un nombre de requêtes fixe, quel que soit le nombre d'articles.
 */
@Injectable()
export class CycleCountBoard {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly shelves: ShelfReader,
    private readonly lastCounts: LastCounts,
    private readonly doubts: StockDoubtRepository,
    private readonly openCounts: OpenCountScopes,
    private readonly cadences: CountCadenceRepository,
    private readonly sales: SalesCostReader,
    private readonly clock: Clock,
  ) {}

  /** @throws {CycleCountOutsideWarehouseError} */
  async of(warehouseId: string): Promise<DueBoard> {
    const warehouse = await requireLocation(this.locations, warehouseId);
    if (warehouse.kind !== "warehouse" || warehouse.status !== "active") {
      throw new CycleCountOutsideWarehouseError(warehouse.name);
    }
    const today = instantToLocal(this.clock.now()).day;
    const [book, counted, doubts, scopes, cadence, classes] = await Promise.all([
      this.shelves.at(warehouseId),
      this.lastCounts.at(warehouseId),
      this.doubts.openAt(warehouseId),
      this.openCounts.at(warehouseId),
      this.cadences.load(),
      this.classes(today),
    ]);
    const items = dueItems({
      pieces: piecesOf(book),
      lastCountedOn: new Map(
        counted.map(({ sku, countedAt }) => [sku, instantToLocal(countedAt).day]),
      ),
      classes,
      doubts: new Map(doubts.map(({ sku, binId, raisedAt }) => [sku, { binId, raisedAt }])),
      // Un inventaire d'adresses ne cherche pas l'article partout : il reste à compter.
      beingCounted: (sku) =>
        scopes.some((scope) => scope.kind !== "bins" && inScope(scope, "", sku)),
      cadence,
      today,
    });
    return { warehouse, items };
  }

  private async classes(today: string): Promise<ReadonlyMap<string, ItemClass>> {
    const costs = await this.sales.costsOver({
      from: shiftMonths(today, -CLASSIFIED_MONTHS),
      to: today,
    });
    return itemClasses(
      costs.map(({ sku, total }) => ({ sku, costMillicents: total.costMillicents })),
    );
  }
}

/** Les pièces de l'entrepôt et de l'en-ligne qu'il héberge : ils partagent les étagères. */
function piecesOf(book: ShelfBook): ReadonlyMap<string, number> {
  const pieces = new Map<string, number>();
  for (const shelf of book.shelves) {
    const balance = shelfBalance(shelf);
    if (balance !== 0) {
      pieces.set(shelf.sku, (pieces.get(shelf.sku) ?? 0) + balance);
    }
  }
  return pieces;
}
