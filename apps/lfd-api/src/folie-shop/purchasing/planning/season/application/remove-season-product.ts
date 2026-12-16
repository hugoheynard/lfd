import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { ProductVariantsReader } from "../../../../catalogue/channels/index.js";
import { SeasonRepository } from "../domain/ports/season.repository.js";
import { SEASON_FACTS } from "../domain/season-facts.js";
import { mutateSeason } from "./season-support.js";

export class RemoveSeasonProductCommand {
  constructor(
    readonly seasonId: string,
    readonly productId: string,
  ) {}
}

/** Retire un produit de l'assortiment : sa ligne du plan de ventes part avec lui, le journal la garde. */
@CommandHandler(RemoveSeasonProductCommand)
export class RemoveSeasonProductHandler implements ICommandHandler<
  RemoveSeasonProductCommand,
  void
> {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly catalogue: ProductVariantsReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ seasonId, productId }: RemoveSeasonProductCommand): Promise<void> {
    const known = await this.catalogue.variantsOf([productId]);
    await mutateSeason(
      { seasons: this.seasons, journal: this.journal, uow: this.uow },
      seasonId,
      SEASON_FACTS.productRemoved,
      (season) => {
        season.removeProduct(productId);
        return { productId, product: known.get(productId)?.productName.fr ?? productId };
      },
    );
  }
}
