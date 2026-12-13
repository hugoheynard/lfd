import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { readAxesDeclaration, type AxesPayload } from "../application/axes-declaration.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class DeclareProductAxesCommand {
  constructor(
    readonly productId: string,
    readonly payload: AxesPayload,
  ) {}
}

/**
 * Déclare les axes du produit : sa grille, ses couleurs, ses formats.
 *
 * La grille et les couleurs sont lues au référentiel et apportées au produit,
 * qui refuse une grille ou une couleur ajoutée hors service, et le retrait
 * d'une valeur qu'une déclinaison non supprimée porte. Ajouter un axe à un
 * produit déjà décliné est permis. Les mêmes axes renvoyés ne s'écrivent pas.
 */
@CommandHandler(DeclareProductAxesCommand)
export class DeclareProductAxesHandler implements ICommandHandler<DeclareProductAxesCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: DeclareProductAxesCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, async (product) => {
      const declaration = await readAxesDeclaration(
        this.sources,
        this.ids,
        command.payload,
        product.axes.colourIds,
      );
      if (!product.declareAxes(declaration)) {
        return changed([]);
      }
      return changed([
        productFact(product, PRODUCT_FACTS.axesDeclared, {
          sizeChartId: product.axes.sizeChartId,
          colours: product.axes.colourIds.length,
          formats: product.axes.declaredFormats.length,
        }),
      ]);
    });
  }
}
