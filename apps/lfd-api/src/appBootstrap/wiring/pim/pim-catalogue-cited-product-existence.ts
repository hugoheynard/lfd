import { Injectable } from "@nestjs/common";

import { ProductSkusReader } from "../../../pim/catalogue/product/domain/ports/product-skus.reader.js";
import { CitedProductExistenceReader } from "../../../pim/reference/ingredients/domain/ports/cited-product-existence.reader.js";

/**
 * Ce que le CATALOGUE répond à la provenance sur l'existence d'une fiche : une
 * fiche a toujours un SKU (`ProductSkusReader`), aucune table n'est lue ici.
 */
@Injectable()
export class PimCatalogueCitedProductExistence extends CitedProductExistenceReader {
  constructor(private readonly skus: ProductSkusReader) {
    super();
  }

  async exists(productId: string): Promise<boolean> {
    return (await this.skus.productSkusOf([productId])).has(productId);
  }
}
