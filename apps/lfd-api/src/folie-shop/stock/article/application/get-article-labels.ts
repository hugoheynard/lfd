import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantSnapshotReader, type ArticleLabel } from "../../../catalogue/channels/index.js";

export class GetArticleLabelsQuery {
  constructor(readonly skus: readonly string[]) {}
}

/** Ce qui s'imprime sur l'étiquette d'un article. */
export interface PrintedLabel {
  readonly sku: string;
  /** `null` : le catalogue ne connaît pas ce SKU, et les deux champs suivants sont `null`. */
  readonly article: ArticleLabel | null;
  readonly gtin: string | null;
  /** TTC, en centimes ; `null` : pas encore de prix. */
  readonly priceCents: number | null;
}

/**
 * **Que porte l'étiquette de ces articles ?** (`plan-stock.md`, § 6) Par lot de
 * SKU, en une lecture du catalogue : les déclinaisons arrêtées comprises, dont
 * il reste des pièces à étiqueter. Chaque SKU a sa réponse, dans l'ordre
 * demandé ; un inconnu est dit inconnu, jamais omis.
 */
@QueryHandler(GetArticleLabelsQuery)
export class GetArticleLabelsHandler implements IQueryHandler<
  GetArticleLabelsQuery,
  readonly PrintedLabel[]
> {
  constructor(private readonly catalogue: VariantSnapshotReader) {}

  async execute({ skus }: GetArticleLabelsQuery): Promise<readonly PrintedLabel[]> {
    const snapshots = await this.catalogue.snapshotsOf(skus);
    return skus.map((sku) => {
      const variant = snapshots.get(sku);
      if (variant === undefined) {
        return { sku, article: null, gtin: null, priceCents: null };
      }
      const { productId, productName, sizeCode, colourName, gtin, priceCents } = variant;
      return { sku, article: { productId, productName, sizeCode, colourName }, gtin, priceCents };
    });
  }
}
