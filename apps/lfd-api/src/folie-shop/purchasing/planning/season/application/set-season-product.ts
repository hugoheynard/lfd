import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { ProductVariantsReader } from "../../../../catalogue/channels/index.js";
import type { SeasonProduct } from "../domain/entities/season-product.js";
import {
  SeasonProductArchivedError,
  SeasonProductUnknownError,
} from "../domain/errors/season-errors.js";
import { SeasonRepository } from "../domain/ports/season.repository.js";
import { SEASON_FACTS } from "../domain/season-facts.js";
import { mutateSeason } from "./season-support.js";

export class SetSeasonProductCommand {
  constructor(
    readonly seasonId: string,
    readonly product: SeasonProduct,
  ) {}
}

/**
 * Met un produit dans l'assortiment d'une saison, ou corrige sa ligne du plan
 * de ventes (`plan-stock.md`, § 10.3 bis) : permanent ou non, quantité visée,
 * produits de référence. Le catalogue connaît chacun d'eux ; un produit de
 * référence peut être archivé, il a vendu l'an dernier.
 */
@CommandHandler(SetSeasonProductCommand)
export class SetSeasonProductHandler implements ICommandHandler<SetSeasonProductCommand, void> {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly catalogue: ProductVariantsReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ seasonId, product }: SetSeasonProductCommand): Promise<void> {
    const asked = [product.productId, ...product.referenceProductIds];
    const known = await this.catalogue.variantsOf(asked);
    const unknown = asked.find((id) => !known.has(id));
    const entry = known.get(product.productId);
    if (entry === undefined || unknown !== undefined) {
      throw new SeasonProductUnknownError(unknown ?? product.productId);
    }
    if (entry.archived) {
      throw new SeasonProductArchivedError(entry.productName.fr);
    }
    await mutateSeason(
      { seasons: this.seasons, journal: this.journal, uow: this.uow },
      seasonId,
      SEASON_FACTS.productSet,
      (season) =>
        season.setProduct(product)
          ? {
              productId: product.productId,
              product: entry.productName.fr,
              carryOver: product.carryOver,
              targetPieces: product.targetPieces,
              referenceProducts: product.referenceProductIds.map(
                (id) => known.get(id)?.productName.fr ?? id,
              ),
            }
          : null,
    );
  }
}
