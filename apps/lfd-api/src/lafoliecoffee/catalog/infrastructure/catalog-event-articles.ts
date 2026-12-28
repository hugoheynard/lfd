import { Injectable } from "@nestjs/common";

import { type EventArticle, EventArticles } from "../../../events/channels/commerce/index.js";
import { staffViewer } from "../domain/catalog-viewer.js";
import { type CatalogItem, ProductCatalogReader } from "../domain/ports/product-catalog.reader.js";

/**
 * **Les produits qu'une ligne d'événement peut nommer**, lus comme la saisie de
 * l'équipe lit le catalogue (`staffViewer("pro")`) : la commande de l'atelier
 * passera par elle, et un produit choisi ici doit s'y retrouver. Aucun prix ne
 * traverse.
 */
@Injectable()
export class CatalogEventArticles extends EventArticles {
  constructor(private readonly catalog: ProductCatalogReader) {
    super();
  }

  async list(): Promise<readonly EventArticle[]> {
    return (await this.catalog.all(staffViewer("pro"))).map(toEventArticle);
  }

  async resolve(skus: readonly string[]): Promise<ReadonlyMap<string, EventArticle>> {
    const items = await this.catalog.resolveMany(skus, staffViewer("pro"));
    return new Map([...items].map(([sku, item]) => [sku, toEventArticle(item)]));
  }
}

function toEventArticle(item: CatalogItem): EventArticle {
  return { sku: item.sku, name: item.name, saleUnit: item.saleUnit };
}
