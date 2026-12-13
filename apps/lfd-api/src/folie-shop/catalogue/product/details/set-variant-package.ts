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

export class SetVariantPackageCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
    readonly parcel: ParcelInput,
  ) {}
}

/**
 * Pose le colis d'une déclinaison — ses dimensions et son poids — ou, avec
 * `null`, la rend au colis par défaut de sa catégorie (`plan-catalogue.md`,
 * § 5.4, § 5.6). Le même colis renvoyé ne s'écrit pas.
 */
@CommandHandler(SetVariantPackageCommand)
export class SetVariantPackageHandler implements ICommandHandler<SetVariantPackageCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetVariantPackageCommand): Promise<void> {
    const parcel = parcelFrom(command.parcel);
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, async (product) => {
      const revision = product.variantDetails().setPackage(command.variantId, parcel);
      if (revision === null) {
        return changed([]);
      }
      const labels = await axisLabelsFor(this.sources, product);
      return changed([
        variantFact(product, revision.after, labels, VARIANT_FACTS.packageChanged, {
          ...parcelDetails(parcel),
        }),
      ]);
    });
  }
}
