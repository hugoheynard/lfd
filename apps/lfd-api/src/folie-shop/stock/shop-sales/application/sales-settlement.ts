import { Injectable } from "@nestjs/common";

import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { StockBell } from "../../shared/application/stock-bell.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import {
  SurplusReservations,
  type ReleasedHolder,
} from "../../surplus/application/surplus-reservations.js";
import type { ShopSales } from "../domain/entities/shop-sales.js";
import { SHOP_SALES_SOURCE_TYPE, salePosting } from "../domain/services/shop-sales-posting.js";

/**
 * **Ce que des ventes font au stock** (`plan-stock.md`, § 8) : elles sortent
 * ce qu'il y a, au plus, et relâchent les promesses que ce reste ne couvre
 * plus. L'ordre des verrous est celui de tout constat : les transferts, la
 * valeur des articles, puis leurs soldes.
 */
@Injectable()
export class SalesSettlement {
  constructor(
    private readonly shelves: ShelfReader,
    private readonly surplus: SurplusReservations,
    private readonly values: StockValues,
    private readonly postings: StockPostings,
    private readonly bell: StockBell,
  ) {}

  async settle(sales: ShopSales, shopName: string): Promise<readonly ReleasedHolder[]> {
    const { locationId } = sales;
    const skus = sales.stockPieces.map((pieces) => pieces.sku);
    const keys = skus.map((itemRef) => ({ locationId, itemRef, lotRef: NO_LOT }));
    const foreseen = await this.surplus.foresee(keys);
    await this.values.lockMany([...new Set([...skus, ...foreseen.itemRefs])].sort(compareCodes));
    const present = await this.shelves.at(locationId, skus);
    sales.measureAgainst((sku) => present.onHandOf(sku, locationId));
    const deltas = sales.stockPieces
      .filter((line) => line.posted > 0)
      .map(({ sku, posted }) => ({ locationId, itemRef: sku, lotRef: NO_LOT, delta: -posted }))
      .sort((a, b) => compareCodes(a.itemRef, b.itemRef));
    const released = await this.surplus.cover(deltas, foreseen);
    sales.noteReleased(released.map(({ name }) => name));
    // Relues après la relâche : le carton d'un transfert rendu au brouillon ne compte plus.
    const exits = salePosting(
      locationId,
      sales.stockPieces,
      await this.shelves.at(locationId, skus),
    );
    if (exits.length > 0) {
      await this.postings.post({ type: SHOP_SALES_SOURCE_TYPE, id: sales.id }, exits);
    }
    this.bell.promiseReleased(
      {
        id: sales.id,
        cause: `les ventes de « ${shopName} » du ${sales.soldOn}`,
        link: `/folie-shop/stock/ventes/${sales.id}`,
      },
      released,
    );
    return released;
  }
}
