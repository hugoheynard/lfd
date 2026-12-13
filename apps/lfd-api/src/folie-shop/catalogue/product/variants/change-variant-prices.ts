import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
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

export class ChangeVariantPricesCommand {
  constructor(
    readonly productId: string,
    readonly variantIds: readonly string[],
    readonly priceCents: number,
  ) {}
}

/**
 * Le même prix TTC sur plusieurs déclinaisons du produit, en un geste : tout
 * ou rien. Une déclinaison d'un autre produit fait refuser le geste entier.
 * Un fait et une ligne d'historique par déclinaison dont le prix bouge.
 */
@CommandHandler(ChangeVariantPricesCommand)
export class ChangeVariantPricesHandler implements ICommandHandler<
  ChangeVariantPricesCommand,
  void
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: ChangeVariantPricesCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, async (product) => {
      const changes = product.changePrices(
        command.variantIds,
        command.priceCents,
        this.clock.now(),
      );
      if (changes.length === 0) {
        return changed([]);
      }
      const labels = await axisLabelsFor(this.sources, product);
      return changed(
        changes.map((change) =>
          variantFact(product, change.variant, labels, VARIANT_FACTS.priceChanged, {
            fromCents: change.fromCents,
          }),
        ),
      );
    });
  }
}
