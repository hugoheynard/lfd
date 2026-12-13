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

export class ChangeVariantPriceCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
    readonly priceCents: number,
  ) {}
}

/**
 * Change le prix TTC d'une déclinaison. Le changement s'inscrit dans
 * l'historique, à l'instant du `Clock`, dans la transaction du prix (§ 5.10).
 * Le même prix renvoyé ne s'écrit pas.
 */
@CommandHandler(ChangeVariantPriceCommand)
export class ChangeVariantPriceHandler implements ICommandHandler<ChangeVariantPriceCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: ChangeVariantPriceCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, async (product) => {
      const change = product.changePrice(command.variantId, command.priceCents, this.clock.now());
      if (change === null) {
        return changed([]);
      }
      const labels = await axisLabelsFor(this.sources, product);
      return changed([
        variantFact(product, change.variant, labels, VARIANT_FACTS.priceChanged, {
          fromCents: change.fromCents,
        }),
      ]);
    });
  }
}
