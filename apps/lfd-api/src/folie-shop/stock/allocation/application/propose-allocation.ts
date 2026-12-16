import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { BinStockReader } from "../../availability/domain/ports/bin-stock.reader.js";
import type { BinHolding } from "../../availability/domain/services/take-from-bins.js";
import { StockOnHandReader } from "../../channels/stock-on-hand.reader.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import {
  allocationRoute,
  proposedBins,
  type AllocationDirection,
} from "../domain/services/stock-allocation.js";

export class ProposeAllocationQuery {
  constructor(
    readonly onlineLocationId: string,
    readonly direction: AllocationDirection,
    readonly lines: readonly { readonly sku: string; readonly quantity: number }[],
  ) {}
}

/** Les adresses proposées pour un SKU ; leur somme est sous `quantity` quand le stock ne suffit pas. */
export interface AllocationProposalLine {
  readonly sku: string;
  readonly quantity: number;
  /** Le disponible d'où partent les pièces : au-delà, le geste est refusé. */
  readonly available: number;
  readonly bins: readonly BinHolding[];
}

/**
 * Propose les adresses d'une allocation ou d'une désallocation
 * (`plan-stock.md`, § 5.1). Une lecture : l'équipe valide, ou choisit d'autres
 * adresses.
 */
@QueryHandler(ProposeAllocationQuery)
export class ProposeAllocationHandler implements IQueryHandler<
  ProposeAllocationQuery,
  readonly AllocationProposalLine[]
> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly stock: BinStockReader,
    private readonly onHand: StockOnHandReader,
    private readonly kits: VirtualKitsReader,
  ) {}

  async execute(query: ProposeAllocationQuery): Promise<readonly AllocationProposalLine[]> {
    const online = await requireLocation(this.locations, query.onlineLocationId);
    const route = allocationRoute(online, query.direction);
    const skus = [...new Set(query.lines.map((line) => line.sku))];
    await refuseVirtualKits(this.kits, skus, "moved");
    const [stock, held] = await Promise.all([
      this.stock.placed({ locationIds: [route.from, route.to], skus }),
      this.onHand.onHandOf(skus),
    ]);
    return query.lines.map(({ sku, quantity }) => ({
      sku,
      quantity,
      available:
        held.get(sku)?.find((holding) => holding.locationId === route.from)?.available ?? 0,
      bins: proposedBins(
        online.id,
        query.direction,
        stock.filter((level) => level.sku === sku),
        quantity,
      ),
    }));
  }
}
