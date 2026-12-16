import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SeasonNotFoundError } from "../../season/domain/errors/season-errors.js";
import { SeasonReader } from "../../season/domain/ports/season.reader.js";
import { SeasonPlanBoard, type PlannedProduct } from "./season-plan-board.js";

export interface SalesPlanView {
  readonly seasonId: string;
  readonly code: string;
  /** Par nom de produit. */
  readonly products: readonly PlannedProduct[];
}

export class GetSalesPlanQuery {
  constructor(readonly seasonId: string) {}
}

/** **Le plan de ventes d'une saison** et ce qu'il reste à acheter (`plan-stock.md`, § 10.3 bis). */
@QueryHandler(GetSalesPlanQuery)
export class GetSalesPlanHandler implements IQueryHandler<GetSalesPlanQuery, SalesPlanView> {
  constructor(
    private readonly seasons: SeasonReader,
    private readonly board: SeasonPlanBoard,
  ) {}

  async execute({ seasonId }: GetSalesPlanQuery): Promise<SalesPlanView> {
    const season = await this.seasons.one(seasonId);
    if (season === null) {
      throw new SeasonNotFoundError(seasonId);
    }
    const products = await this.board.of(season);
    return {
      seasonId,
      code: season.code,
      products: [...products].sort(
        (a, b) =>
          (a.productName?.fr ?? "").localeCompare(b.productName?.fr ?? "", "fr") ||
          (a.productId < b.productId ? -1 : 1),
      ),
    };
  }
}
