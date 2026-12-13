import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import {
  axisLabelsFor,
  changed,
  changeProduct,
  variantFact,
} from "../application/product-support.js";
import { GtinHolders } from "../domain/ports/gtin-holders.js";
import { ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { VARIANT_FACTS } from "../domain/product-facts.js";
import { Gtin } from "../domain/value-objects/gtin.js";

export class SetVariantBarcodeCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
    /** `null` efface. */
    readonly gtin: string | null,
  ) {}
}

/**
 * Pose le code-barres (GTIN) d'une déclinaison, ou l'efface. Un code porté
 * par une autre déclinaison non supprimée du catalogue est refusé (409) en le
 * nommant ; deux saisies concurrentes du même code butent sur la clé unique
 * de la base, et la seconde est refusée de même.
 */
@CommandHandler(SetVariantBarcodeCommand)
export class SetVariantBarcodeHandler implements ICommandHandler<SetVariantBarcodeCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly holders: GtinHolders,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetVariantBarcodeCommand): Promise<void> {
    const gtin = command.gtin === null ? null : Gtin.of(command.gtin);
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, async (product) => {
      const holder = gtin === null ? null : await this.holders.holderOf(gtin);
      const revision = product.variantDetails().setBarcode(command.variantId, gtin, holder);
      if (revision === null) {
        return changed([]);
      }
      const labels = await axisLabelsFor(this.sources, product);
      return changed([
        variantFact(product, revision.after, labels, VARIANT_FACTS.barcodeChanged, {
          from: revision.before.gtin?.value ?? null,
          to: gtin?.value ?? null,
        }),
      ]);
    });
  }
}
