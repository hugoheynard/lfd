import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";
import { ProductionReference } from "../domain/value-objects/references.js";

export class SetProductionReferenceCommand {
  constructor(
    readonly productId: string,
    /** `null` efface ; l'atelier est facultatif. */
    readonly reference: { readonly reference: string; readonly workshop: string | null } | null,
  ) {}
}

/**
 * Pose la référence de modèle d'un produit que la Folie Shop produit —
 * patron, fiche technique — et son atelier, ou l'efface (`plan-catalogue.md`,
 * § 5.4). La même renvoyée ne s'écrit pas.
 */
@CommandHandler(SetProductionReferenceCommand)
export class SetProductionReferenceHandler implements ICommandHandler<
  SetProductionReferenceCommand,
  void
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetProductionReferenceCommand): Promise<void> {
    const input = command.reference;
    const reference =
      input === null ? null : ProductionReference.of(input.reference, input.workshop);
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, (product) => {
      if (!product.presentation.setProductionReference(reference)) {
        return changed([]);
      }
      return changed([
        productFact(product, PRODUCT_FACTS.productionReferenceChanged, {
          productionReference: reference?.reference ?? null,
          workshop: reference?.workshop ?? null,
        }),
      ]);
    });
  }
}
