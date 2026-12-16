import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CategoryNamesReader, type LocalizedText } from "../../../../catalogue/channels/index.js";
import { SeasonNotFoundError } from "../../season/domain/errors/season-errors.js";
import { SeasonReader } from "../../season/domain/ports/season.reader.js";
import { OpenToBuyRepository } from "../domain/ports/open-to-buy.repository.js";
import {
  budgetLines,
  budgetTotals,
  type BudgetLine,
  type BudgetTotals,
} from "../domain/services/budget-board.js";
import { SeasonSpendings } from "./season-spendings.js";

/** `categoryId` et `categoryName` à `null` : « sans catégorie ». */
export interface NamedBudgetLine extends BudgetLine {
  readonly categoryName: LocalizedText | null;
}

export interface SeasonBudgetView {
  readonly seasonId: string;
  readonly code: string;
  readonly rates: readonly { readonly currencyCode: string; readonly perEuro: string }[];
  readonly categories: readonly NamedBudgetLine[];
  readonly totals: BudgetTotals;
}

export class GetSeasonBudgetQuery {
  constructor(readonly seasonId: string) {}
}

/** **Budget, engagé, reçu et reste** d'une saison, par catégorie (`plan-stock.md`, § 10.3 bis). */
@QueryHandler(GetSeasonBudgetQuery)
export class GetSeasonBudgetHandler implements IQueryHandler<
  GetSeasonBudgetQuery,
  SeasonBudgetView
> {
  constructor(
    private readonly seasons: SeasonReader,
    private readonly budgets: OpenToBuyRepository,
    private readonly spendings: SeasonSpendings,
    private readonly categories: CategoryNamesReader,
  ) {}

  async execute({ seasonId }: GetSeasonBudgetQuery): Promise<SeasonBudgetView> {
    const season = await this.seasons.one(seasonId);
    if (season === null) {
      throw new SeasonNotFoundError(seasonId);
    }
    const openToBuy = await this.budgets.load(seasonId);
    const snapshot = openToBuy.toPersistence();
    const lines = budgetLines(snapshot.budgets, await this.spendings.of(snapshot));
    const names = await this.categories.namesOf(
      lines.flatMap(({ categoryId }) => (categoryId === null ? [] : [categoryId])),
    );
    return {
      seasonId,
      code: season.code,
      rates: openToBuy.rateTexts,
      categories: lines
        .map((line) => ({ ...line, categoryName: names.get(line.categoryId ?? "") ?? null }))
        .sort(byName),
      totals: budgetTotals(lines),
    };
  }
}

/** Par nom ; « sans catégorie » à la fin. */
function byName(a: NamedBudgetLine, b: NamedBudgetLine): number {
  return (
    Number(a.categoryId === null) - Number(b.categoryId === null) ||
    (a.categoryName?.fr ?? "").localeCompare(b.categoryName?.fr ?? "", "fr")
  );
}
