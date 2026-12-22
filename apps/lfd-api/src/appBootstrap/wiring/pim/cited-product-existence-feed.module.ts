import { Global, Module } from "@nestjs/common";

import { CatalogueModule } from "../../../pim/catalogue/catalogue.module.js";
import { CitedProductExistenceReader } from "../../../pim/reference/ingredients/domain/ports/cited-product-existence.reader.js";
import { PimCatalogueCitedProductExistence } from "./pim-catalogue-cited-product-existence.js";

/**
 * **Ce que la provenance demande au catalogue**, relié :
 * `CitedProductExistenceReader`, pour qu'une composition vide ne se rende que
 * pour une fiche qui existe. Les ingrédients déclarent, le catalogue répond.
 *
 * Lié ici et non par un import de module : le catalogue lit déjà les
 * ingrédients, et l'inverse ferait un cycle.
 */
@Global()
@Module({
  imports: [CatalogueModule],
  providers: [
    { provide: CitedProductExistenceReader, useClass: PimCatalogueCitedProductExistence },
  ],
  exports: [CitedProductExistenceReader],
})
export class CitedProductExistenceFeedModule {}
