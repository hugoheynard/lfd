import { Injectable } from "@nestjs/common";

import { withCatalogueSnapshot } from "../../catalog/application/catalogue-snapshot-scope.js";
import { ProductCatalogReader } from "../../catalog/domain/ports/product-catalog.reader.js";
import { AudienceSkuReader } from "../domain/ports/audience-sku.reader.js";
import { staffViewer } from "../../catalog/domain/catalog-viewer.js";

/**
 * Les SKU servis à quelqu'un, lus par le port du catalogue pour les DEUX
 * audiences : `resolveMany` applique `servedTo`, on n'a qu'à réunir.
 *
 * Lus dans le catalogue en mémoire, comme les suggestions : le compteur
 * d'audience ne chiffre rien, il demande seulement « ce produit existe-t-il ? ».
 * La règle qui fait relire la base à une écriture vise ce qui se paie
 * (`lint:pricing-snapshot-scope`) ; elle ne s'applique pas à un compteur de vues.
 */
@Injectable()
export class CatalogAudienceSkuReader extends AudienceSkuReader {
  constructor(private readonly catalog: ProductCatalogReader) {
    super();
  }

  async servedAmong(skus: readonly string[]): Promise<ReadonlySet<string>> {
    const [pro, publicItems] = await withCatalogueSnapshot(() =>
      Promise.all([
        this.catalog.resolveMany(skus, staffViewer("pro")),
        this.catalog.resolveMany(skus, staffViewer("public")),
      ]),
    );
    return new Set([...pro.keys(), ...publicItems.keys()]);
  }
}
