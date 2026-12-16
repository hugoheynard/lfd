import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../../platform/time/clock.js";
import {
  ProductVariantsReader,
  type LocalizedText,
  type ProductVariants,
} from "../../../../catalogue/channels/index.js";
import { ReceivedPiecesReader, SoldPiecesReader } from "../../../../stock/channels/index.js";
import { SeasonNotFoundError } from "../../season/domain/errors/season-errors.js";
import { SeasonReader } from "../../season/domain/ports/season.reader.js";
import { weeksAcross } from "../../shared/domain/iso-week.js";
import { sellThrough, type SellThrough } from "../domain/services/sell-through.js";

/** Une taille d'un produit, couleurs confondues ; `sizeCode` à `null` : pas d'axe taille. */
export interface SizeSellThrough extends SellThrough {
  readonly sizeCode: string | null;
}

export interface ProductSellThrough extends SellThrough {
  readonly productId: string;
  readonly productName: LocalizedText;
  readonly categoryId: string;
  readonly carryOver: boolean;
  readonly sizes: readonly SizeSellThrough[];
}

export interface SellThroughView {
  readonly seasonId: string;
  readonly code: string;
  /** Le reçu compte depuis ce jour, le vendu depuis `salesFrom`. */
  readonly receivedFrom: string;
  readonly salesFrom: string;
  readonly salesTo: string;
  readonly products: readonly ProductSellThrough[];
}

export class GetSellThroughQuery {
  constructor(readonly seasonId: string) {}
}

/**
 * **L'écoulement d'une saison**, par produit et par taille, semaine après
 * semaine (`plan-stock.md`, § 10.3 bis). Avant la première vente, aucune
 * semaine ; tant que rien n'est reçu, aucune part.
 */
@QueryHandler(GetSellThroughQuery)
export class GetSellThroughHandler implements IQueryHandler<GetSellThroughQuery, SellThroughView> {
  constructor(
    private readonly seasons: SeasonReader,
    private readonly catalogue: ProductVariantsReader,
    private readonly sold: SoldPiecesReader,
    private readonly received: ReceivedPiecesReader,
    private readonly clock: Clock,
  ) {}

  async execute({ seasonId }: GetSellThroughQuery): Promise<SellThroughView> {
    const season = await this.seasons.one(seasonId);
    if (season === null) {
      throw new SeasonNotFoundError(seasonId);
    }
    const { code, buyingFrom, salesFrom, salesTo } = season;
    const today = instantToLocal(this.clock.now()).day;
    const to = today < salesTo ? today : salesTo;
    const known = await this.catalogue.variantsOf(
      season.products.map(({ productId }) => productId),
    );
    const skus = [...known.values()].flatMap(({ variants }) => variants.map(({ sku }) => sku));
    const [sold, received] = await Promise.all([
      this.sold.soldOver(skus, { from: salesFrom, to }),
      this.received.receivedOver(skus, { from: buyingFrom, to }),
    ]);
    const mondays = weeksAcross(salesFrom, to);
    const flowOf = (some: readonly string[]) => sellThrough(new Set(some), mondays, sold, received);
    const products = season.products.flatMap(({ productId, carryOver }) => {
      const entry = known.get(productId);
      return entry === undefined ? [] : [{ ...productFlow(entry, flowOf), carryOver }];
    });
    return {
      ...{ seasonId, code, salesFrom, salesTo, receivedFrom: buyingFrom },
      products: products.sort((a, b) => a.productName.fr.localeCompare(b.productName.fr, "fr")),
    };
  }
}

function productFlow(
  { productId, productName, categoryId, variants }: ProductVariants,
  flowOf: (skus: readonly string[]) => SellThrough,
): Omit<ProductSellThrough, "carryOver"> {
  const sizes = [...new Set(variants.map(({ sizeCode }) => sizeCode))];
  return {
    ...{ productId, productName, categoryId },
    ...flowOf(variants.map(({ sku }) => sku)),
    sizes: sizes.map((sizeCode) => ({
      sizeCode,
      ...flowOf(variants.filter((variant) => variant.sizeCode === sizeCode).map(({ sku }) => sku)),
    })),
  };
}
