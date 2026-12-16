import { Injectable } from "@nestjs/common";

import { IncomingSupplyReader } from "../../../purchasing/channels/index.js";
import { IncomingStockReader, type IncomingStock } from "../../channels/incoming-stock.reader.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { TransfersInTransit } from "../domain/ports/transfers-in-transit.js";

/**
 * L'à venir assemblé (`plan-stock.md`, § 5.5) : ce que les achats publient
 * pour les entrepôts, et les transferts en route vers chaque emplacement.
 */
@Injectable()
export class AssembledIncomingStock extends IncomingStockReader {
  constructor(
    private readonly supply: IncomingSupplyReader,
    private readonly transfers: TransfersInTransit,
  ) {
    super();
  }

  async incomingOf(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, readonly IncomingStock[]>> {
    const bySku = new Map<string, IncomingStock[]>();
    if (skus.length === 0) {
      return bySku;
    }
    const [supplied, carried] = await Promise.all([
      this.supply.incomingOf(skus),
      this.transfers.carrying(skus),
    ]);
    const bought = [...supplied.values()].flat().map(({ warehouseId, ...incoming }) => ({
      ...incoming,
      locationId: warehouseId,
    }));
    const soonest = [...bought, ...carried].sort(
      (a, b) =>
        compareCodes(a.expectedOn, b.expectedOn) ||
        compareCodes(a.source.reference, b.source.reference),
    );
    for (const incoming of soonest) {
      bySku.set(incoming.sku, [...(bySku.get(incoming.sku) ?? []), incoming]);
    }
    return bySku;
  }
}
