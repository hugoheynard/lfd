import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantByBarcodeReader,
  VariantClassificationReader,
  type ArticleLabel,
} from "../../../catalogue/channels/index.js";

export class FindArticlesByCodeQuery {
  constructor(readonly codes: readonly string[]) {}
}

/** Ce qu'un code lu désigne. */
export interface CodeLookup {
  readonly code: string;
  /** `false` : aucun article ne porte ce code, et les deux champs suivants sont `null`. */
  readonly known: boolean;
  readonly sku: string | null;
  readonly article: ArticleLabel | null;
}

/**
 * **Quel article porte ce code ?** (`plan-stock.md`, § 6) Par lot de codes lus
 * — un GTIN, ou le SKU d'une étiquette interne —, pour ranger au scan et
 * saisir les ventes d'une boutique. Chaque code a sa réponse, dans l'ordre
 * demandé ; un code inconnu est dit inconnu, jamais omis.
 */
@QueryHandler(FindArticlesByCodeQuery)
export class FindArticlesByCodeHandler implements IQueryHandler<
  FindArticlesByCodeQuery,
  readonly CodeLookup[]
> {
  constructor(
    private readonly barcodes: VariantByBarcodeReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ codes }: FindArticlesByCodeQuery): Promise<readonly CodeLookup[]> {
    const skus = await this.barcodes.skusByCode(codes);
    const label = await articleLabeller(
      this.catalogue,
      [...skus.values()].map((sku) => ({ sku })),
    );
    return codes.map((code) => {
      const sku = skus.get(code);
      return sku === undefined
        ? { code, known: false, sku: null, article: null }
        : { code, known: true, ...label({ sku }) };
    });
  }
}
