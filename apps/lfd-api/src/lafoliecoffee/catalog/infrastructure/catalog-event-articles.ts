import { Injectable } from "@nestjs/common";

import { type EventArticle, EventArticles } from "../../../events/channels/commerce/index.js";
import { staffViewer } from "../domain/catalog-viewer.js";
import { type CatalogItem, ProductCatalogReader } from "../domain/ports/product-catalog.reader.js";

/**
 * **Les produits qu'une ligne d'événement peut nommer** : le rayon public. La commande
 * de l'atelier est celle d'un particulier, et un produit choisi ici doit pouvoir s'y
 * commander. Aucun prix ne traverse.
 */
@Injectable()
export class CatalogEventArticles extends EventArticles {
  constructor(private readonly catalog: ProductCatalogReader) {
    super();
  }

  async list(): Promise<readonly EventArticle[]> {
    return (await this.catalog.all(staffViewer("public"))).map(toEventArticle);
  }

  async resolve(skus: readonly string[]): Promise<ReadonlyMap<string, EventArticle>> {
    const items = await this.catalog.resolveMany(skus, staffViewer("public"));
    return new Map([...items].map(([sku, item]) => [sku, toEventArticle(item)]));
  }
}

function toEventArticle(item: CatalogItem): EventArticle {
  return { sku: item.sku, name: item.name, saleUnit: item.saleUnit };
}
