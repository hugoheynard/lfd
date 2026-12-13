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

export class DeleteVariantCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
  ) {}
}

/**
 * Supprime une déclinaison arrêtée : elle sort des écrans, sa ligne et son
 * SKU restent, sa combinaison redevient libre. Rejouée, la suppression bute
 * sur une déclinaison qui n'existe plus (404).
 */
@CommandHandler(DeleteVariantCommand)
export class DeleteVariantHandler implements ICommandHandler<DeleteVariantCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: DeleteVariantCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, async (product) => {
      const variant = product.deleteVariant(command.variantId);
      const labels = await axisLabelsFor(this.sources, product);
      return changed([variantFact(product, variant, labels, VARIANT_FACTS.deleted)]);
    });
  }
}
