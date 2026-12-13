import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { assertImagesKnown } from "../application/media-support.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import { ProductImageLibrary } from "../domain/ports/product-image-library.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class SetColourMediaCommand {
  constructor(
    readonly productId: string,
    readonly colourId: string,
    /** Les URL de la médiathèque, dans l'ordre ; vide : la couleur n'a plus de galerie. */
    readonly images: readonly string[],
  ) {}
}

/**
 * Pose la **galerie d'une couleur** du produit (`plan-catalogue.md`, § 5.8) :
 * la boutique la montre quand le client choisit cette couleur, avant la
 * galerie générale, et sa première image sert de vignette. La couleur doit
 * être de l'axe du produit ; chaque image déposée à la médiathèque, une fois.
 *
 * Le fait cite la couleur par identifiant ET par son nom français du moment.
 */
@CommandHandler(SetColourMediaCommand)
export class SetColourMediaHandler implements ICommandHandler<SetColourMediaCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly library: ProductImageLibrary,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetColourMediaCommand): Promise<void> {
    const { colourId } = command;
    await assertImagesKnown(this.library, command.images);
    const [colour] = await this.sources.colours([colourId]);
    const colourName = colour?.name ?? colourId;
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, (product) => {
      if (!product.presentation.setColourMedia(colourId, command.images, colourName)) {
        return changed([]);
      }
      const images = product.presentation.galleries.colour(colourId);
      return changed([
        productFact(product, PRODUCT_FACTS.colourMediaChanged, {
          colourId,
          colour: colourName,
          images: [...images],
          count: images.length,
        }),
      ]);
    });
  }
}
