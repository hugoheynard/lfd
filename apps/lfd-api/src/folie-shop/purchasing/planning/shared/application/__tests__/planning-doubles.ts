import {
  ActiveVariantsReader,
  CategoryNamesReader,
  ProductVariantsReader,
  VariantClassificationReader,
  type ActiveVariant,
  type LocalizedText,
  type ProductVariants,
  type VariantClassification,
} from "../../../../../catalogue/channels/index.js";
import {
  IncomingStockReader,
  ReceivedPiecesReader,
  ReceivedValuesReader,
  SoldPiecesReader,
  StockOnHandReader,
  WeeklySalesReader,
  type IncomingStock,
  type LocationSales,
  type StockDayRange,
  type StockOnHand,
  type WeeklyPieces,
} from "../../../../../stock/channels/index.js";
import { OpenToBuy, type OpenToBuySnapshot } from "../../../budget/domain/entities/open-to-buy.js";
import {
  BudgetAcceptance,
  type BudgetAcceptanceSnapshot,
} from "../../../budget/domain/entities/budget-acceptance.js";
import { BudgetAcceptances } from "../../../budget/domain/ports/budget-acceptances.js";
import { OpenToBuyRepository } from "../../../budget/domain/ports/open-to-buy.repository.js";
import {
  SeasonPurchasesReader,
  type SeasonPurchase,
} from "../../../budget/domain/ports/season-purchases.reader.js";
import {
  Season,
  type SeasonSnapshot,
  type SeasonStatus,
} from "../../../season/domain/entities/season.js";
import { SeasonReader, type SeasonSummary } from "../../../season/domain/ports/season.reader.js";
import { SeasonRepository } from "../../../season/domain/ports/season.repository.js";
import { mondayOf } from "../../domain/iso-week.js";
import { DraftedPiecesReader } from "../../domain/ports/drafted-pieces.reader.js";

/**
 * Les doubles de la planification : des dépôts qui rangent l'instantané et
 * rendent un agrégat NEUF, et des lecteurs qui CALCULENT sur leurs lignes.
 */

/** Une déclinaison du catalogue doublé, dont toutes les lectures se déduisent. */
export interface CatalogueRow {
  readonly sku: string;
  readonly productId: string;
  readonly categoryId: string;
  readonly sizeCode?: string;
  readonly active?: boolean;
  readonly archived?: boolean;
}

export class PlannedCatalogue {
  constructor(readonly rows: CatalogueRow[] = []) {}

  readonly variants: ActiveVariantsReader = new CatalogueVariants(this);
  readonly classifications: VariantClassificationReader = new CatalogueClassifications(this);
  readonly products: ProductVariantsReader = new CatalogueProducts(this);
  readonly categories: CategoryNamesReader = new CatalogueCategories(this);
}

class CatalogueVariants extends ActiveVariantsReader {
  constructor(private readonly catalogue: PlannedCatalogue) {
    super();
  }

  all(): Promise<readonly ActiveVariant[]> {
    return Promise.resolve(
      this.catalogue.rows
        .filter(({ active, archived }) => active !== false && archived !== true)
        .map(({ sku, productId }) => ({
          ...{ sku, productId, productName: { fr: productId }, productPublished: true },
        })),
    );
  }
}

class CatalogueClassifications extends VariantClassificationReader {
  constructor(private readonly catalogue: PlannedCatalogue) {
    super();
  }

  classificationsOf(skus: readonly string[]): Promise<ReadonlyMap<string, VariantClassification>> {
    const found = this.catalogue.rows.filter(({ sku }) => skus.includes(sku));
    return Promise.resolve(new Map(found.map((row) => [row.sku, classified(row)])));
  }
}

class CatalogueProducts extends ProductVariantsReader {
  constructor(private readonly catalogue: PlannedCatalogue) {
    super();
  }

  variantsOf(productIds: readonly string[]): Promise<ReadonlyMap<string, ProductVariants>> {
    const found = new Map<string, ProductVariants>();
    for (const row of this.catalogue.rows.filter(({ productId }) =>
      productIds.includes(productId),
    )) {
      const { productId, categoryId, sku, sizeCode = null, active = true } = row;
      found.set(productId, {
        ...{
          productId,
          categoryId,
          productName: { fr: productId },
          archived: row.archived === true,
        },
        variants: [...(found.get(productId)?.variants ?? []), { sku, sizeCode, active }],
      });
    }
    return Promise.resolve(found);
  }
}

class CatalogueCategories extends CategoryNamesReader {
  constructor(private readonly catalogue: PlannedCatalogue) {
    super();
  }

  namesOf(categoryIds: readonly string[]): Promise<ReadonlyMap<string, LocalizedText>> {
    const known = this.catalogue.rows.filter(({ categoryId }) => categoryIds.includes(categoryId));
    return Promise.resolve(
      new Map(known.map(({ categoryId }) => [categoryId, { fr: `Catégorie ${categoryId}` }])),
    );
  }
}

function classified({ sku, productId, categoryId, ...row }: CatalogueRow): VariantClassification {
  return {
    ...{ sku, productId, categoryId, productName: { fr: productId } },
    ...{ sizeId: row.sizeCode ?? null, sizeCode: row.sizeCode ?? null },
    ...{ colourId: null, colourName: null, supplierName: null, supplierReference: null },
    active: row.active !== false,
  };
}

/** Le dépôt et le lecteur des saisons, sur les mêmes lignes. */
export class InMemorySeasons extends SeasonRepository {
  readonly rows = new Map<string, SeasonSnapshot>();
  readonly reader: SeasonReader = new SeasonRows(this.rows);
  saves = 0;

  load(id: string): Promise<Season | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Season.rehydrate(row));
  }

  save(season: Season): Promise<void> {
    this.saves += 1;
    this.rows.set(season.id, season.toPersistence());
    return Promise.resolve();
  }
}

class SeasonRows extends SeasonReader {
  constructor(private readonly rows: ReadonlyMap<string, SeasonSnapshot>) {
    super();
  }

  list(status: SeasonStatus): Promise<readonly SeasonSummary[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter((row) => row.status === status)
        .map(({ products, ...head }) => ({ ...head, productCount: products.length })),
    );
  }

  one(id: string): Promise<SeasonSnapshot | null> {
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  lastFinished(before: string, limit: number): Promise<readonly SeasonSnapshot[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter(({ salesTo }) => salesTo < before)
        .sort((a, b) => (a.salesTo > b.salesTo ? -1 : 1))
        .slice(0, limit),
    );
  }

  seasonalProductIds(): Promise<ReadonlySet<string>> {
    const lines = [...this.rows.values()]
      .filter(({ status }) => status === "active")
      .flatMap(({ products }) => products);
    const kept = lines.filter(
      ({ productId }) => !lines.some((one) => one.productId === productId && one.carryOver),
    );
    return Promise.resolve(new Set(kept.map(({ productId }) => productId)));
  }
}

export class InMemoryBudgets extends OpenToBuyRepository {
  readonly rows = new Map<string, OpenToBuySnapshot>();

  load(seasonId: string): Promise<OpenToBuy> {
    const empty = { seasonId, budgets: new Map(), rates: new Map() };
    return Promise.resolve(OpenToBuy.rehydrate(this.rows.get(seasonId) ?? empty));
  }

  save(openToBuy: OpenToBuy): Promise<void> {
    this.rows.set(openToBuy.seasonId, openToBuy.toPersistence());
    return Promise.resolve();
  }
}

export class RecordedAcceptances extends BudgetAcceptances {
  readonly rows: BudgetAcceptanceSnapshot[] = [];

  latestFor(orderId: string): Promise<BudgetAcceptance | null> {
    const row = this.rows.filter((one) => one.orderId === orderId).at(-1);
    return Promise.resolve(row === undefined ? null : BudgetAcceptance.rehydrate(row));
  }

  record(acceptance: BudgetAcceptance): Promise<void> {
    this.rows.push(acceptance.toPersistence());
    return Promise.resolve();
  }
}

/** Les commandes passées de la saison, réglées par le test, avec la commande qui les porte. */
export class SettablePurchases extends SeasonPurchasesReader {
  readonly rows: (SeasonPurchase & { readonly orderId: string })[] = [];

  of(_seasonId: string, exceptOrderId: string | null): Promise<readonly SeasonPurchase[]> {
    return Promise.resolve(this.rows.filter(({ orderId }) => orderId !== exceptOrderId));
  }
}

export class SettableReceivedValues extends ReceivedValuesReader {
  readonly values = new Map<string, bigint>();

  receivedValuesOf(ids: readonly string[]): Promise<ReadonlyMap<string, bigint>> {
    return Promise.resolve(new Map([...this.values].filter(([id]) => ids.includes(id))));
  }
}

/** Des pièces d'un SKU, un jour ; rangées par semaine à la lecture. */
interface DayPieces {
  readonly sku: string;
  readonly day: string;
  readonly pieces: number;
}

function weekly(
  rows: readonly DayPieces[],
  skus: readonly string[],
  { from, to }: StockDayRange,
): readonly WeeklyPieces[] {
  return rows
    .filter(({ sku, day }) => skus.includes(sku) && from <= day && day <= to)
    .map(({ sku, day, pieces }) => ({ sku, pieces, monday: mondayOf(day) }));
}

export class SettableSold extends SoldPiecesReader {
  readonly rows: DayPieces[] = [];

  soldOver(skus: readonly string[], days: StockDayRange): Promise<readonly WeeklyPieces[]> {
    return Promise.resolve(weekly(this.rows, skus, days));
  }
}

export class SettableReceivedPieces extends ReceivedPiecesReader {
  readonly rows: DayPieces[] = [];

  receivedOver(skus: readonly string[], days: StockDayRange): Promise<readonly WeeklyPieces[]> {
    return Promise.resolve(weekly(this.rows, skus, days));
  }
}

export class SettableWeeklySales extends WeeklySalesReader {
  readonly rows: LocationSales[] = [];

  weeksOf(skus: readonly string[]): Promise<readonly LocationSales[]> {
    return Promise.resolve(this.rows.filter(({ sku }) => skus.includes(sku)));
  }
}

export class SettableOnHand extends StockOnHandReader {
  readonly rows: StockOnHand[] = [];

  onHandOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>> {
    return Promise.resolve(grouped(this.rows, skus));
  }
}

export class SettableIncoming extends IncomingStockReader {
  readonly rows: IncomingStock[] = [];

  incomingOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly IncomingStock[]>> {
    return Promise.resolve(grouped(this.rows, skus));
  }
}

export class SettableDrafted extends DraftedPiecesReader {
  readonly pieces = new Map<string, number>();

  draftedOf(skus: readonly string[]): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(new Map([...this.pieces].filter(([sku]) => skus.includes(sku))));
  }
}

function grouped<T extends { readonly sku: string }>(
  rows: readonly T[],
  skus: readonly string[],
): ReadonlyMap<string, readonly T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows.filter(({ sku }) => skus.includes(sku))) {
    groups.set(row.sku, [...(groups.get(row.sku) ?? []), row]);
  }
  return groups;
}
