import { ArticleAccess, type ArticleAccessState } from "../../../domain/entities/article-access.js";
import { ArticleAccesses } from "../../../domain/ports/article-accesses.js";

/** Les accès en mémoire ; un SKU qu'on n'a pas posé n'a rien de décidé. */
export class InMemoryArticleAccesses extends ArticleAccesses {
  private readonly rows = new Map<string, ArticleAccessState>();

  constructor(
    states: readonly ArticleAccessState[] = [],
    private readonly steps: string[] = [],
  ) {
    super();
    states.forEach((state) => this.rows.set(state.sku, state));
  }

  load(sku: string): Promise<ArticleAccess | null> {
    return Promise.resolve(ArticleAccess.reconstitute(this.stateOf(sku)));
  }

  loadAnyOf(skus: readonly string[]): Promise<ReadonlyMap<string, ArticleAccess>> {
    return Promise.resolve(
      new Map(skus.map((sku) => [sku, ArticleAccess.reconstitute(this.stateOf(sku))])),
    );
  }

  save(access: ArticleAccess): Promise<void> {
    this.steps.push(`access:${access.sku}`);
    this.rows.set(access.sku, { ...this.stateOf(access.sku), ...access.toPersistence() });
    return Promise.resolve();
  }

  private stateOf(sku: string): ArticleAccessState {
    return (
      this.rows.get(sku) ?? { sku, decided: null, customRecipe: false, hasReservations: false }
    );
  }
}
