import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { InMemoryImageLibrary } from "../../../product/application/__tests__/presentation-doubles.js";
import { Collection } from "../../domain/entities/collection.js";
import type { CollectionSnapshot } from "../../domain/entities/collection-snapshot.js";
import {
  CollectionImageHolders,
  type CollectionImageHolder,
} from "../../domain/ports/collection-image-holders.js";
import {
  CollectionProducts,
  type CollectionProductFacts,
} from "../../domain/ports/collection-products.js";
import { CollectionSlugHolders } from "../../domain/ports/collection-slug-holders.js";
import { CollectionRepository } from "../../domain/ports/collection.repository.js";
import type { CollectionSlugHolder } from "../../domain/services/collection-slug.js";

/**
 * Dépôt en mémoire : il range l'instantané et rend un agrégat NEUF à chaque
 * lecture — sans les produits supprimés, comme l'adaptateur. Les lecteurs
 * d'adresses et de couvertures CALCULENT sur les mêmes lignes.
 */
export class InMemoryCollections extends CollectionRepository {
  readonly rows = new Map<string, CollectionSnapshot>();
  /** L'ordre des appels traversés, lectures comprises. */
  readonly calls: string[] = [];
  saves = 0;

  constructor(private readonly products: InMemoryCollectionProducts) {
    super();
  }

  load(id: string): Promise<Collection | null> {
    this.calls.push(`load:${id}`);
    const row = this.rows.get(id);
    if (row === undefined) {
      return Promise.resolve(null);
    }
    const productIds = row.productIds.filter(
      (productId) => this.products.rows.get(productId)?.status !== "deleted",
    );
    return Promise.resolve(Collection.rehydrate({ ...row, productIds }));
  }

  save(collection: Collection): Promise<void> {
    this.calls.push(`save:${collection.id}`);
    this.saves += 1;
    this.rows.set(collection.id, collection.toPersistence());
    return Promise.resolve();
  }

  /** Range une collection construite par le domaine, sans compter d'écriture. */
  seed(...collections: readonly Collection[]): void {
    for (const collection of collections) {
      this.rows.set(collection.id, collection.toPersistence());
    }
  }
}

/** Les produits, tels que le port les rapporte : un autre agrégat, rangé à la main. */
export class InMemoryCollectionProducts extends CollectionProducts {
  readonly rows = new Map<string, CollectionProductFacts>();
  readonly calls: string[] = [];

  factsOf(id: string): Promise<CollectionProductFacts | null> {
    this.calls.push(`product:${id}`);
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  seed(...products: readonly CollectionProductFacts[]): void {
    for (const product of products) {
      this.rows.set(product.id, product);
    }
  }
}

export class InMemoryCollectionSlugHolders extends CollectionSlugHolders {
  constructor(private readonly collections: InMemoryCollections) {
    super();
  }

  holderOf(slug: string): Promise<CollectionSlugHolder | null> {
    this.collections.calls.push(`slug:${slug}`);
    for (const row of this.collections.rows.values()) {
      if (row.slug === slug || row.formerSlugs.includes(slug)) {
        return Promise.resolve({
          collectionId: row.id,
          name: row.name.fr,
          status: row.status,
          current: row.slug === slug,
        });
      }
    }
    return Promise.resolve(null);
  }
}

/** Qui porte une couverture : cherché dans les collections rangées, supprimées exclues, comme en base. */
export class InMemoryCollectionImageHolders extends CollectionImageHolders {
  constructor(private readonly collections: InMemoryCollections) {
    super();
  }

  usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const counts = new Map<string, number>();
    for (const url of urls) {
      const uses = this.holding(url).length;
      if (uses > 0) {
        counts.set(url, uses);
      }
    }
    return Promise.resolve(counts);
  }

  holdersOf(url: string): Promise<readonly CollectionImageHolder[]> {
    return Promise.resolve(
      this.holding(url).map((row) => ({ collectionId: row.id, label: row.name.fr })),
    );
  }

  private holding(url: string): readonly CollectionSnapshot[] {
    return [...this.collections.rows.values()].filter(
      (row) => row.status !== "deleted" && row.coverUrl === url,
    );
  }
}

/** Les ports d'un geste, doublés. */
export function collectionWorld(journalFailure: Error | null = null) {
  const products = new InMemoryCollectionProducts();
  const collections = new InMemoryCollections(products);
  return {
    collections,
    products,
    slugs: new InMemoryCollectionSlugHolders(collections),
    images: new InMemoryCollectionImageHolders(collections),
    library: new InMemoryImageLibrary(collections.calls),
    journal: new RecordingJournal(journalFailure),
    uow: new DirectUnitOfWork(),
    ids: new FixedIdGenerator("fs"),
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(new Date(0))),
  };
}

export type CollectionWorld = ReturnType<typeof collectionWorld>;
