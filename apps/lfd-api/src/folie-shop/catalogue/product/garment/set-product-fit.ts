import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import type { ModelWearingInput } from "../domain/entities/product-presentation.js";
import { ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";
import { fitOf, FITS } from "../domain/value-objects/fit.js";

export class SetProductFitCommand {
  constructor(
    readonly productId: string,
    /** Un code de `FITS` ; `null` : pas de coupe dite. */
    readonly fit: string | null,
    /** `null` : rien sur le mannequin. */
    readonly model: ModelWearingInput | null,
  ) {}
}

/**
 * Pose la **coupe** d'un produit et ce que porte le mannequin
 * (`plan-catalogue.md`, § 5.4, § 5.5). La grille du produit est lue au
 * référentiel par le geste et apportée au produit, qui juge la taille : elle
 * doit être de sa grille, et encore proposée.
 *
 * Le fait dit la coupe par code ET libellé, et la taille par son code.
 */
@CommandHandler(SetProductFitCommand)
export class SetProductFitHandler implements ICommandHandler<SetProductFitCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetProductFitCommand): Promise<void> {
    const fit = command.fit === null ? null : fitOf(command.fit);
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, async (product) => {
      const chartId = product.axes.sizeChartId;
      const chart =
        command.model === null || chartId === null ? null : await this.sources.sizeChart(chartId);
      if (!product.presentation.setFit(fit, command.model, chart)) {
        return changed([]);
      }
      const { model } = product.presentation.fitting;
      const size = chart?.sizes.find((candidate) => candidate.id === model?.sizeId);
      return changed([
        productFact(product, PRODUCT_FACTS.fitChanged, {
          fit,
          fitLabel: fit === null ? null : FITS[fit],
          modelSizeId: model?.sizeId ?? null,
          modelSizeCode: size?.code ?? null,
          modelHeightCm: model?.heightCm ?? null,
        }),
      ]);
    });
  }
}
