import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import {
  axisLabelsFor,
  changed,
  changeProduct,
  variantFact,
} from "../application/product-support.js";
import { ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { VARIANT_FACTS } from "../domain/product-facts.js";
import { SupplierReference } from "../domain/value-objects/references.js";

export class SetVariantSupplierReferenceCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
    /** `null` efface. */
    readonly reference: { readonly supplier: string; readonly reference: string } | null,
  ) {}
}

/**
 * Pose la référence fournisseur d'une déclinaison achetée — chez qui, sous
 * quelle référence — ou l'efface (`plan-catalogue.md`, § 5.4). Elle coexiste
 * avec la référence de modèle du produit. La même renvoyée ne s'écrit pas.
 */
@CommandHandler(SetVariantSupplierReferenceCommand)
export class SetVariantSupplierReferenceHandler implements ICommandHandler<
  SetVariantSupplierReferenceCommand,
  void
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetVariantSupplierReferenceCommand): Promise<void> {
    const input = command.reference;
    const reference = input === null ? null : SupplierReference.of(input.supplier, input.reference);
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, async (product) => {
      const revision = product.variantDetails().setSupplierReference(command.variantId, reference);
      if (revision === null) {
        return changed([]);
      }
      const labels = await axisLabelsFor(this.sources, product);
      return changed([
        variantFact(product, revision.after, labels, VARIANT_FACTS.supplierReferenceChanged, {
          supplier: reference?.supplier ?? null,
          supplierReference: reference?.reference ?? null,
        }),
      ]);
    });
  }
}
