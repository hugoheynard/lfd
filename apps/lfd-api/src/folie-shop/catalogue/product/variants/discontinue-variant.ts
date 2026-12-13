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

export class DiscontinueVariantCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
  ) {}
}

/**
 * Arrête une déclinaison : plus vendable, toujours visible sur le produit.
 * La déclinaison par défaut est refusée tant qu'une autre n'a pas pris sa
 * place. Arrêter une arrêtée ne fait rien.
 */
@CommandHandler(DiscontinueVariantCommand)
export class DiscontinueVariantHandler implements ICommandHandler<DiscontinueVariantCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: DiscontinueVariantCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, async (product) => {
      const variant = product.discontinueVariant(command.variantId);
      const labels = await axisLabelsFor(this.sources, product);
      return changed(
        variant === null ? [] : [variantFact(product, variant, labels, VARIANT_FACTS.discontinued)],
      );
    });
  }
}
