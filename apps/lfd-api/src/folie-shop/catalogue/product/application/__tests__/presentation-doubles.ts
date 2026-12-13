import { ScopedJournal } from "../../../../../platform/journal/scoped-journal.js";
import {
  ProductImageHolders,
  type ProductImageHolder,
} from "../../domain/ports/product-image-holders.js";
import { ProductImageLibrary } from "../../domain/ports/product-image-library.js";
import type { InMemoryProducts } from "./product-doubles.js";

/** La médiathèque : les URL déposées. */
export class InMemoryImageLibrary extends ProductImageLibrary {
  readonly deposited = new Set<string>();

  constructor(private readonly calls: string[]) {
    super();
  }

  known(urls: readonly string[]): Promise<ReadonlySet<string>> {
    this.calls.push(`library:${String(urls.length)}`);
    return Promise.resolve(new Set(urls.filter((url) => this.deposited.has(url))));
  }
}

/** Qui porte une image : cherché dans les produits rangés, supprimés exclus, comme en base. */
export class InMemoryImageHolders extends ProductImageHolders {
  constructor(private readonly products: InMemoryProducts) {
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

  holdersOf(url: string): Promise<readonly ProductImageHolder[]> {
    return Promise.resolve(this.holding(url));
  }

  private holding(url: string): ProductImageHolder[] {
    return [...this.products.rows.values()]
      .filter((row) => row.status !== "deleted" && row.galleries.shows(url))
      .map((row) => ({ productId: row.id, label: row.name.fr }));
  }
}

/** Un journal de médiathèque qui ne trace rien : il ne sert qu'à frapper un laissez-passer. */
export class TicketDesk extends ScopedJournal<never> {
  protected record(): Promise<void> {
    return Promise.resolve();
  }
}
