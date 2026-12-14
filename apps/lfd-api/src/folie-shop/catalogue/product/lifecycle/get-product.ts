import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { requireProduct } from "../application/product-support.js";
import { PublicationCheck } from "../application/publication-support.js";
import { ProductNotFoundError } from "../domain/errors/product-errors.js";
import { ProductPriceHistoryReader } from "../domain/ports/product-price-history.reader.js";
import {
  ProductReader,
  type ProductView,
  type VariantView,
} from "../domain/ports/product.reader.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { lowestPriceOver, type PriceChange } from "../domain/services/lowest-price.js";
import type { PublicationGap } from "../domain/services/publication-gaps.js";

export class GetProductQuery {
  constructor(readonly id: string) {}
}

/** Une déclinaison de la fiche, avec son prix le plus bas des 30 jours (§ 5.10). */
export interface VariantDetailView extends VariantView {
  /** Le plus bas pratiqué pendant les 30 jours qui précèdent maintenant ; `null` : aucun prix posé. */
  readonly lowestPriceCents30d: number | null;
}

/**
 * La fiche d'un produit telle que l'écran l'ouvre : la vue du produit, ses
 * manques de publication et, par déclinaison, le prix de référence. La fiche
 * n'a rien à relire à côté (`plan-catalogue.md`, § 8.0).
 */
export interface ProductDetailView extends Omit<ProductView, "variants"> {
  readonly variants: readonly VariantDetailView[];
  /** Le même calcul que `GET …/publication-gaps` ; vide : publiable, ou en ligne et complet. */
  readonly publicationGaps: readonly PublicationGap[];
}

/**
 * Un produit, ses axes, ses déclinaisons, ses manques et ses prix de
 * référence ; 404 s'il n'existe pas ou a été supprimé. Les manques se
 * calculent sur l'agrégat, chargé par son dépôt sans rien écrire ; l'historique
 * des prix se lit en une fois pour tout le produit, et la fenêtre se mesure au
 * `Clock`.
 */
@QueryHandler(GetProductQuery)
export class GetProductHandler implements IQueryHandler<GetProductQuery, ProductDetailView> {
  constructor(
    private readonly reader: ProductReader,
    private readonly products: ProductRepository,
    private readonly publication: PublicationCheck,
    private readonly prices: ProductPriceHistoryReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetProductQuery): Promise<ProductDetailView> {
    const view = await this.reader.one(query.id);
    if (view === null) {
      throw new ProductNotFoundError(query.id);
    }
    const product = await requireProduct(this.products, query.id);
    const [publicationGaps, history] = await Promise.all([
      this.publication.gapsOf(product),
      this.prices.ofProduct(query.id),
    ]);
    const now = this.clock.now();
    const byVariant = groupByVariant(history);
    return {
      ...view,
      publicationGaps,
      variants: view.variants.map((variant) => ({
        ...variant,
        lowestPriceCents30d: lowestPriceOver(byVariant.get(variant.id) ?? [], now),
      })),
    };
  }
}

function groupByVariant(history: readonly PriceChange[]): ReadonlyMap<string, PriceChange[]> {
  const byVariant = new Map<string, PriceChange[]>();
  for (const change of history) {
    byVariant.set(change.variantId, [...(byVariant.get(change.variantId) ?? []), change]);
  }
  return byVariant;
}
