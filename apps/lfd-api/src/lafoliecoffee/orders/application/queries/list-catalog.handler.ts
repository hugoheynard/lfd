import type { CatalogItemView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { familyView } from "../../../catalog/domain/catalog-family.js";
import { minQuantityFor } from "../../../catalog/domain/catalog-min-quantities.js";
import { orderMultipleFor } from "../../../catalog/domain/catalog-order-multiples.js";
import { ProductCatalogReader } from "../../../catalog/domain/ports/product-catalog.reader.js";
import { ListCatalogQuery } from "./list-catalog.query.js";
import { staffViewer } from "../../../catalog/domain/catalog-viewer.js";

/**
 * Rend le catalogue. Une projection sans logique : le port a déjà rangé et
 * trié — ici on ne fait que refuser de laisser fuir un champ interne.
 */
@QueryHandler(ListCatalogQuery)
export class ListCatalogHandler implements IQueryHandler<
  ListCatalogQuery,
  readonly CatalogItemView[]
> {
  constructor(private readonly catalog: ProductCatalogReader) {}

  async execute(): Promise<readonly CatalogItemView[]> {
    const items = await this.catalog.all(staffViewer("pro"));
    return items.map((item) => ({
      sku: item.sku,
      name: item.name,
      unitPriceMillicents: item.unitPriceMillicents,
      vatRate: item.vatRate,
      family: item.family === null ? null : familyView(item.family),
      // Déprécié, servi à `null` tant qu'un front déployé le lit.
      category: null,
      // L'unité de vente (`vente-au-poids.md`, P5) : au poids, le prix
      // ci-dessus est au kilo, et la saisie se fait en grammes au pas de l'article.
      saleUnit: item.saleUnit,
      weightStepGrams: item.weightStepGrams,
      weightMinGrams: item.weightMinGrams,
      // Le minimum PRO (Q6) : ce catalogue compose une commande pour une
      // société — le même que la passation staff refusera en dessous.
      minQuantity: minQuantityFor(item.minQuantities, "pro"),
      // Le multiple PRO, pour la même raison (`plan-multiple-de-commande.md`, X2).
      orderMultiple: orderMultipleFor(item.orderMultiples, "pro"),
    }));
  }
}
