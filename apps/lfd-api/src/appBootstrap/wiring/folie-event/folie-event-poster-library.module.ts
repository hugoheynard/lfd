import { Global, Injectable, Module } from "@nestjs/common";

import { PosterLibrary } from "../../../folie-event/programme/posters/domain/poster-library.js";
import { PrismaImageCatalogue } from "../../../media/infrastructure/prisma-image-catalogue.js";
import { MediaModule } from "../../../media/media.module.js";

/** Ce que la médiathèque répond à Folie Event : lesquelles de ces images sont déposées. */
@Injectable()
export class MediaPosterLibrary extends PosterLibrary {
  constructor(private readonly catalogue: PrismaImageCatalogue) {
    super();
  }

  async known(urls: readonly string[]): Promise<ReadonlySet<string>> {
    return new Set((await this.catalogue.describe(urls)).keys());
  }
}

/**
 * **Le fil des affiches de Folie Event, relié.** Folie Event DÉCLARE ce dont il
 * a besoin, la médiathèque le sait, et seule la racine connaît les deux.
 * `@Global` : Folie Event ne peut pas importer ce module sans dépendre de la racine.
 */
@Global()
@Module({
  imports: [MediaModule],
  providers: [{ provide: PosterLibrary, useClass: MediaPosterLibrary }],
  exports: [PosterLibrary],
})
export class FolieEventPosterLibraryModule {}
