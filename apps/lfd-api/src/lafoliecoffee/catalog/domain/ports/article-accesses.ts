import type { ArticleAccess } from "../entities/article-access.js";

/** Port des accès d'articles — charge et rend l'agrégat. */
export abstract class ArticleAccesses {
  /** `null` : le SKU n'est plus au catalogue. */
  abstract load(sku: string): Promise<ArticleAccess | null>;

  /**
   * Les accès de ces SKU, retirés de la vente compris — l'origine d'un article
   * détaché l'est souvent. En une lecture ; un SKU inconnu manque du résultat.
   */
  abstract loadAnyOf(skus: readonly string[]): Promise<ReadonlyMap<string, ArticleAccess>>;

  /** @param at l'instant du geste, pour une ligne de décision qui n'existait pas. */
  abstract save(access: ArticleAccess, at: Date): Promise<void>;
}
