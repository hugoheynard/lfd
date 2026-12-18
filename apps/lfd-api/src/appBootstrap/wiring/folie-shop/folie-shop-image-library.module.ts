import { Global, Injectable, Module } from "@nestjs/common";

import { ProductImageLibrary } from "../../../folie-shop/catalogue/channels/media/product-image-library.js";
import { MediaModule } from "../../../media/media.module.js";
import { PrismaImageCatalogue } from "../../../media/infrastructure/prisma-image-catalogue.js";

/**
 * Ce que la médiathèque répond à la Folie Shop : lesquelles de ces images sont
 * déposées. Une seule lecture, celle qui décrit les images aux porteurs.
 */
@Injectable()
export class MediaProductImageLibrary extends ProductImageLibrary {
  constructor(private readonly catalogue: PrismaImageCatalogue) {
    super();
  }

  async known(urls: readonly string[]): Promise<ReadonlySet<string>> {
    return new Set((await this.catalogue.describe(urls)).keys());
  }
}

/**
 * **Le fil des images de la Folie Shop, relié** — le pendant
 * d'`ImageCatalogueModule` pour le référentiel du café : le produit textile
 * DÉCLARE ce dont il a besoin, la médiathèque le sait, et seule la racine de
 * composition connaît les deux. `media → folie-shop` est interdit, et la
 * médiathèque ne publie pas cette lecture dans ses canaux.
 *
 * `@Global` pour la raison des autres fils : le consommateur du port est
 * `folie-shop/`, qui ne peut pas importer ce module sans dépendre de la racine.
 */
@Global()
@Module({
  imports: [MediaModule],
  providers: [{ provide: ProductImageLibrary, useClass: MediaProductImageLibrary }],
  exports: [ProductImageLibrary],
})
export class FolieShopImageLibraryModule {}
