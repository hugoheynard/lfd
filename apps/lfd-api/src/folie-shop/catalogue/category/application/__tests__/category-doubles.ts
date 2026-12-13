import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Category } from "../../domain/entities/category.js";
import type { CategorySnapshot } from "../../domain/entities/category-snapshot.js";
import {
  CategoryContentsReader,
  type CategoryContents,
} from "../../domain/ports/category-contents.js";
import { CategoryLineage, type CategoryParent } from "../../domain/ports/category-lineage.js";
import { CategoryTreeLock } from "../../domain/ports/category-tree-lock.js";
import { CategorySlugHolders } from "../../domain/ports/category-slug-holders.js";
import { CategoryRepository } from "../../domain/ports/category.repository.js";
import type { CategorySlugHolder } from "../../domain/services/category-slug.js";

/**
 * Dépôt en mémoire : il range l'instantané et rend un agrégat NEUF à chaque
 * lecture. Les lecteurs de l'arbre, des contenus et des adresses CALCULENT
 * sur les mêmes lignes au lieu de simuler : une règle d'arbre ou d'unicité
 * ne peut pas être verte par construction.
 */
export class InMemoryCategories extends CategoryRepository {
  readonly rows = new Map<string, CategorySnapshot>();
  /** L'ordre des appels traversés, lectures comprises. */
  readonly calls: string[] = [];
  saves = 0;

  load(id: string): Promise<Category | null> {
    this.calls.push(`load:${id}`);
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Category.rehydrate(row));
  }

  save(category: Category): Promise<void> {
    this.calls.push(`save:${category.id}`);
    this.saves += 1;
    this.rows.set(category.id, category.toPersistence());
    return Promise.resolve();
  }

  /** Range une catégorie construite par le domaine, sans compter d'écriture. */
  seed(...categories: readonly Category[]): void {
    for (const category of categories) {
      this.rows.set(category.id, category.toPersistence());
    }
  }
}

export class InMemoryCategoryLineage extends CategoryLineage {
  constructor(private readonly categories: InMemoryCategories) {
    super();
  }

  parentOf(id: string): Promise<CategoryParent | null> {
    this.categories.calls.push(`lineage:${id}`);
    const row = this.categories.rows.get(id);
    if (row === undefined) {
      return Promise.resolve(null);
    }
    const ancestorIds: string[] = [];
    let next = row.parentId;
    while (next !== null) {
      ancestorIds.push(next);
      next = this.categories.rows.get(next)?.parentId ?? null;
    }
    return Promise.resolve({ id, name: row.name.fr, status: row.status, ancestorIds });
  }
}

export class InMemoryCategoryContents extends CategoryContentsReader {
  /** Les produits non archivés rangés dans chaque catégorie : ils vivent dans un autre agrégat. */
  readonly products = new Map<string, number>();

  constructor(private readonly categories: InMemoryCategories) {
    super();
  }

  contentsOf(categoryId: string): Promise<CategoryContents> {
    this.categories.calls.push(`contents:${categoryId}`);
    const activeSubcategories = [...this.categories.rows.values()].filter(
      (row) => row.parentId === categoryId && row.status === "active",
    ).length;
    return Promise.resolve({
      activeSubcategories,
      activeProducts: this.products.get(categoryId) ?? 0,
    });
  }
}

export class InMemoryCategorySlugHolders extends CategorySlugHolders {
  constructor(private readonly categories: InMemoryCategories) {
    super();
  }

  holderOf(slug: string): Promise<CategorySlugHolder | null> {
    this.categories.calls.push(`slug:${slug}`);
    for (const row of this.categories.rows.values()) {
      if (row.slug === slug || row.formerSlugs.includes(slug)) {
        return Promise.resolve({
          categoryId: row.id,
          name: row.name.fr,
          status: row.status,
          current: row.slug === slug,
        });
      }
    }
    return Promise.resolve(null);
  }
}

/** Le verrou de l'arbre : il note le moment où il est pris, dans le même fil que les lectures. */
export class RecordingCategoryTreeLock extends CategoryTreeLock {
  constructor(private readonly categories: InMemoryCategories) {
    super();
  }

  acquire(): Promise<void> {
    this.categories.calls.push("lock");
    return Promise.resolve();
  }
}

/** Les ports d'un geste, doublés. */
export function categoryWorld(journalFailure: Error | null = null) {
  const categories = new InMemoryCategories();
  return {
    categories,
    lineage: new InMemoryCategoryLineage(categories),
    contents: new InMemoryCategoryContents(categories),
    slugs: new InMemoryCategorySlugHolders(categories),
    lock: new RecordingCategoryTreeLock(categories),
    journal: new RecordingJournal(journalFailure),
    uow: new DirectUnitOfWork(),
    ids: new FixedIdGenerator("fs"),
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(new Date(0))),
  };
}

export type CategoryWorld = ReturnType<typeof categoryWorld>;
