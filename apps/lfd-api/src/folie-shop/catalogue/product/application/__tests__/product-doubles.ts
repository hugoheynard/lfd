import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CategoryTreeLock } from "../../../category/domain/ports/category-tree-lock.js";
import { Product } from "../../domain/entities/product.js";
import type { ProductSnapshot } from "../../domain/entities/product-snapshot.js";
import { adultChart, colours, TEES } from "../../domain/entities/__tests__/product-fixtures.js";
import {
  ProductAxisSources,
  type ColourFacts,
  type SizeChartFacts,
} from "../../domain/ports/product-axis-sources.js";
import {
  ProductCategories,
  type ProductCategoryFacts,
} from "../../domain/ports/product-categories.js";
import { GtinHolders, type GtinHolder } from "../../domain/ports/gtin-holders.js";
import { ProductCodeAvailability } from "../../domain/ports/product-code-availability.js";
import { ProductRepository } from "../../domain/ports/product.repository.js";
import type { PriceChange } from "../../domain/services/lowest-price.js";
import type { Gtin } from "../../domain/value-objects/gtin.js";

/**
 * Dépôt en mémoire : il range l'instantané et rend un agrégat NEUF à chaque
 * lecture ; l'historique des prix s'y accumule comme en base. Tous les
 * doubles notent leurs appels dans le même fil, pour vérifier l'ordre.
 */
export class InMemoryProducts extends ProductRepository {
  readonly rows = new Map<string, ProductSnapshot>();
  readonly history: PriceChange[] = [];
  saves = 0;

  constructor(readonly calls: string[]) {
    super();
  }

  load(id: string): Promise<Product | null> {
    this.calls.push(`load:${id}`);
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Product.rehydrate(row));
  }

  save(product: Product): Promise<void> {
    this.calls.push(`save:${product.id}`);
    this.saves += 1;
    const snapshot = product.toPersistence();
    this.history.push(...snapshot.priceChanges);
    this.rows.set(product.id, { ...snapshot, priceChanges: [] });
    return Promise.resolve();
  }

  seed(product: Product): void {
    this.rows.set(product.id, { ...product.toPersistence(), priceChanges: [] });
  }
}

export class InMemoryProductCategories extends ProductCategories {
  readonly rows = new Map<string, ProductCategoryFacts>([
    [TEES.id, TEES],
    ["cat-mugs", { id: "cat-mugs", name: "Mugs", status: "active" }],
    ["cat-old", { id: "cat-old", name: "Ancienne", status: "archived" }],
  ]);

  constructor(private readonly calls: string[]) {
    super();
  }

  placementOf(id: string): Promise<ProductCategoryFacts | null> {
    this.calls.push(`category:${id}`);
    return Promise.resolve(this.rows.get(id) ?? null);
  }
}

export class InMemoryAxisSources extends ProductAxisSources {
  charts: readonly SizeChartFacts[] = [adultChart()];
  colourRows: readonly ColourFacts[] = colours();

  constructor(private readonly calls: string[]) {
    super();
  }

  sizeChart(id: string): Promise<SizeChartFacts | null> {
    this.calls.push(`chart:${id}`);
    return Promise.resolve(this.charts.find((chart) => chart.id === id) ?? null);
  }

  colours(ids: readonly string[]): Promise<readonly ColourFacts[]> {
    this.calls.push("colours");
    return Promise.resolve(this.colourRows.filter((colour) => ids.includes(colour.id)));
  }
}

/** Les racines prises : celles des produits rangés. */
export class InMemoryProductCodes extends ProductCodeAvailability {
  constructor(private readonly products: InMemoryProducts) {
    super();
  }

  isTaken(code: string): Promise<boolean> {
    this.products.calls.push(`code:${code}`);
    return Promise.resolve([...this.products.rows.values()].some((row) => row.code === code));
  }
}

/** Qui porte un code : cherché dans les produits rangés, déclinaisons supprimées exclues, comme en base. */
export class InMemoryGtinHolders extends GtinHolders {
  constructor(private readonly products: InMemoryProducts) {
    super();
  }

  holderOf(gtin: Gtin): Promise<GtinHolder | null> {
    this.products.calls.push(`gtin:${gtin.key}`);
    for (const row of this.products.rows.values()) {
      const variant = row.variants.find(
        (candidate) => candidate.status !== "deleted" && candidate.gtin?.equals(gtin) === true,
      );
      if (variant !== undefined) {
        return Promise.resolve({
          variantId: variant.id,
          sku: variant.sku,
          productName: row.name.fr,
        });
      }
    }
    return Promise.resolve(null);
  }
}

export class RecordingTreeLock extends CategoryTreeLock {
  constructor(private readonly calls: string[]) {
    super();
  }

  acquire(): Promise<void> {
    this.calls.push("lock");
    return Promise.resolve();
  }
}

/** Un instant de repère, sans rapport avec l'horloge murale. */
export const NOW = new Date(0);

/** Les ports d'un geste du produit, doublés. */
export function productWorld(journalFailure: Error | null = null) {
  const calls: string[] = [];
  const products = new InMemoryProducts(calls);
  return {
    calls,
    products,
    categories: new InMemoryProductCategories(calls),
    sources: new InMemoryAxisSources(calls),
    codes: new InMemoryProductCodes(products),
    gtins: new InMemoryGtinHolders(products),
    lock: new RecordingTreeLock(calls),
    journal: new RecordingJournal(journalFailure),
    uow: new DirectUnitOfWork(),
    ids: new FixedIdGenerator("fs"),
    clock: new FixedClock(NOW),
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(NOW)),
  };
}

export type ProductWorld = ReturnType<typeof productWorld>;
