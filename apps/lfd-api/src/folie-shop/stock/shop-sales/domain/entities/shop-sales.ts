import { addDays } from "@lfd/contracts";

import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import { itemRef, STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import { piecesFor, type VirtualKitContents } from "../../../kit/domain/services/virtual-kits.js";
import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockLocationNotActiveError } from "../../../location/domain/errors/location-errors.js";
import {
  DuplicateSoldSkuError,
  EmptyShopSalesError,
  FutureSalesDayError,
  InvalidSalesDayError,
  NotAShopError,
} from "../errors/shop-sales-errors.js";
import { measured, stockPieces, type SoldLine, type SoldPieces } from "../services/sold-pieces.js";

const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

/** Une ligne de ventes : ce que la caisse dit, et ce que le stock en a pu sortir. */
export type ShopSalesLine = SoldLine;

/** Le lot à plat. */
export interface ShopSalesSnapshot {
  readonly id: string;
  readonly locationId: string;
  /** Le jour de Paris des ventes. */
  readonly soldOn: string;
  /** Il s'ajoute à un lot déjà saisi pour ce jour. */
  readonly supplement: boolean;
  readonly recordedBy: string;
  readonly recordedAt: Date;
  readonly lines: readonly ShopSalesLine[];
  /** Les promesses que ce constat a relâchées, par leur nom. */
  readonly releasedHolders: readonly string[];
}

/** Ce que la caisse dit. */
export interface ShopSalesInput {
  readonly id: string;
  readonly shop: StockLocation;
  readonly soldOn: string;
  /** Le jour de Paris, au `Clock`. */
  readonly today: string;
  readonly supplement: boolean;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
  /** Les kits virtuels du lot, et leur contenu ; absent : il n'y en a pas. */
  readonly kits?: VirtualKitContents | undefined;
  readonly by: string;
  readonly at: Date;
}

/**
 * **Un lot de ventes de boutique** (`plan-stock.md`, § 8) : un constat, pas
 * une demande — les pièces sont déjà parties. Il ne se refuse donc jamais
 * pour manque de stock : ce qui dépasse le physique se note `missing`, et
 * devient un écart à inventorier. Enregistré, il ne change plus.
 *
 * Un **kit virtuel** vendu reste lisible comme le kit : sa ligne garde son SKU,
 * et ses composants disent ce qui est sorti (§ 7.5).
 */
export class ShopSales {
  private constructor(private state: ShopSalesSnapshot) {}

  /**
   * @throws {NotAShopError | StockLocationNotActiveError | InvalidSalesDayError | FutureSalesDayError}
   * @throws {EmptyShopSalesError | DuplicateSoldSkuError | InvalidItemRefError | InvalidStockQuantityError}
   */
  static record(input: ShopSalesInput): ShopSales {
    const { shop } = input;
    if (shop.kind !== "shop") {
      throw new NotAShopError(shop.name);
    }
    if (shop.status !== "active") {
      throw new StockLocationNotActiveError(shop.name);
    }
    return new ShopSales({
      id: input.id,
      locationId: shop.id,
      soldOn: pastDay(input.soldOn, input.today),
      supplement: input.supplement,
      recordedBy: input.by,
      recordedAt: input.at,
      lines: checkedLines(input.lines).map(({ sku, quantity }) => ({
        ...{ sku, quantity },
        posted: quantity,
        missing: 0,
        components: piecesFor(input.kits?.get(sku) ?? [], quantity).map((one) => ({
          ...{ sku: one.sku, quantity: one.quantity },
          ...{ posted: one.quantity, missing: 0 },
        })),
      })),
      releasedHolders: [],
    });
  }

  get id(): string {
    return this.state.id;
  }
  get locationId(): string {
    return this.state.locationId;
  }
  get soldOn(): string {
    return this.state.soldOn;
  }
  get lines(): readonly ShopSalesLine[] {
    return this.state.lines;
  }

  /** Ce que le lot demande au stock, article par article : les composants à la place de leur kit. */
  get stockPieces(): readonly SoldPieces[] {
    return stockPieces(this.state.lines);
  }

  /** Confronte les ventes au physique : on ne sort que ce qu'il y a. */
  measureAgainst(onHandOf: (sku: string) => number): void {
    this.state = { ...this.state, lines: measured(this.state.lines, onHandOf) };
  }

  /** Garde le nom des promesses que le constat a relâchées. */
  noteReleased(holders: readonly string[]): void {
    this.state = { ...this.state, releasedHolders: holders };
  }

  toPersistence(): ShopSalesSnapshot {
    return this.state;
  }
}

function checkedLines<T extends { readonly sku: string; readonly quantity: number }>(
  lines: readonly T[],
): readonly T[] {
  if (lines.length === 0) {
    throw new EmptyShopSalesError();
  }
  const seen = new Set<string>();
  for (const { sku, quantity } of lines) {
    itemRef(sku);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > STOCK_QUANTITY_MAX) {
      throw new InvalidStockQuantityError(sku, quantity);
    }
    if (seen.has(sku)) {
      throw new DuplicateSoldSkuError(sku);
    }
    seen.add(sku);
  }
  return lines;
}

function pastDay(value: string, today: string): string {
  const day = value.trim();
  // Un jour du calendrier se relit à l'identique ; un 31 février glisserait en mars.
  if (!DAY_SHAPE.test(day) || addDays(day, 0) !== day) {
    throw new InvalidSalesDayError(value);
  }
  if (day > today) {
    throw new FutureSalesDayError(day);
  }
  return day;
}
