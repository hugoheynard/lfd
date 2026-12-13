import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { parcelDetails, parcelFrom, type ParcelInput } from "../application/details-support.js";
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

export class SetVariantPackagesCommand {
  constructor(
    readonly productId: string,
    readonly variantIds: readonly string[],
    readonly parcel: ParcelInput,
  ) {}
}

/**
 * Le même colis sur plusieurs déclinaisons du produit, en un geste : tout ou
 * rien. Une déclinaison d'un autre produit, ou arrêtée, fait refuser le geste
 * entier. Un fait par déclinaison dont le colis change.
 */
@CommandHandler(SetVariantPackagesCommand)
export class SetVariantPackagesHandler implements ICommandHandler<SetVariantPackagesCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetVariantPackagesCommand): Promise<void> {
    const parcel = parcelFrom(command.parcel);
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, async (product) => {
      const revisions = product.variantDetails().setPackages(command.variantIds, parcel);
      if (revisions.length === 0) {
        return changed([]);
      }
      const labels = await axisLabelsFor(this.sources, product);
      return changed(
        revisions.map((revision) =>
          variantFact(product, revision.after, labels, VARIANT_FACTS.packageChanged, {
            ...parcelDetails(parcel),
          }),
        ),
      );
    });
  }
}
