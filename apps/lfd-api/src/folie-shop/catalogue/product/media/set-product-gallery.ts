import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { assertImagesKnown } from "../application/media-support.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { ProductImageLibrary } from "../domain/ports/product-image-library.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class SetProductGalleryCommand {
  constructor(
    readonly productId: string,
    /** Les URL de la médiathèque, dans l'ordre ; vide : plus de galerie générale. */
    readonly images: readonly string[],
  ) {}
}

/**
 * Pose la **galerie générale** d'un produit — ambiance, détails communs à
 * toutes ses couleurs (`plan-catalogue.md`, § 5.8) : l'ordre est celui de la
 * boutique. Chaque image doit être déposée à la médiathèque ; une image deux
 * fois est refusée. La même galerie renvoyée ne s'écrit pas.
 */
@CommandHandler(SetProductGalleryCommand)
export class SetProductGalleryHandler implements ICommandHandler<SetProductGalleryCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly library: ProductImageLibrary,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetProductGalleryCommand): Promise<void> {
    await assertImagesKnown(this.library, command.images);
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, (product) => {
      if (!product.presentation.setGallery(command.images)) {
        return changed([]);
      }
      const images = product.presentation.galleries.general;
      return changed([
        productFact(product, PRODUCT_FACTS.galleryChanged, {
          images: [...images],
          count: images.length,
        }),
      ]);
    });
  }
}
