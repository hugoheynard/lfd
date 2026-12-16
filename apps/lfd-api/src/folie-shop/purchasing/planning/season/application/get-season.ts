import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ProductVariantsReader, type LocalizedText } from "../../../../catalogue/channels/index.js";
import type { SeasonProduct } from "../domain/entities/season-product.js";
import type { SeasonSnapshot } from "../domain/entities/season.js";
import { SeasonNotFoundError } from "../domain/errors/season-errors.js";
import { SeasonReader } from "../domain/ports/season.reader.js";

/** Un produit de l'assortiment, nommé ; `null` : supprimé du catalogue depuis. */
export interface NamedSeasonProduct extends SeasonProduct {
  readonly productName: LocalizedText | null;
  readonly categoryId: string | null;
}

export interface SeasonView extends Omit<SeasonSnapshot, "products"> {
  readonly products: readonly NamedSeasonProduct[];
}

export class GetSeasonQuery {
  constructor(readonly seasonId: string) {}
}

/** Une saison et son assortiment, par nom de produit ; 404 si elle n'existe pas. */
@QueryHandler(GetSeasonQuery)
export class GetSeasonHandler implements IQueryHandler<GetSeasonQuery, SeasonView> {
  constructor(
    private readonly seasons: SeasonReader,
    private readonly catalogue: ProductVariantsReader,
  ) {}

  async execute({ seasonId }: GetSeasonQuery): Promise<SeasonView> {
    const season = await this.seasons.one(seasonId);
    if (season === null) {
      throw new SeasonNotFoundError(seasonId);
    }
    const known = await this.catalogue.variantsOf(
      season.products.map(({ productId }) => productId),
    );
    const products = season.products.map((product) => {
      const entry = known.get(product.productId);
      return {
        ...product,
        productName: entry?.productName ?? null,
        categoryId: entry?.categoryId ?? null,
      };
    });
    return {
      ...season,
      products: products.sort(
        (a, b) =>
          (a.productName?.fr ?? "").localeCompare(b.productName?.fr ?? "", "fr") ||
          (a.productId < b.productId ? -1 : 1),
      ),
    };
  }
}
