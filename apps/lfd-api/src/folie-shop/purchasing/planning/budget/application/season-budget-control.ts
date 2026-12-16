import { Injectable } from "@nestjs/common";

import { CategoryNamesReader } from "../../../../catalogue/channels/index.js";
import type { PurchaseOrder } from "../../../purchase-order/domain/entities/purchase-order.js";
import { SeasonBudgetGate } from "../../../purchase-order/domain/ports/season-budget.gate.js";
import { requireSeason } from "../../season/application/season-support.js";
import { SeasonRepository } from "../../season/domain/ports/season.repository.js";
import {
  BudgetAcceptanceOutdatedError,
  SeasonBudgetExceededError,
  SeasonBudgetUnknownError,
} from "../domain/errors/budget-errors.js";
import { BudgetAcceptances } from "../domain/ports/budget-acceptances.js";
import { OpenToBuyRepository } from "../domain/ports/open-to-buy.repository.js";
import { needsAcceptance, type OrderImpact } from "../domain/services/budget-board.js";
import { SeasonSpendings } from "./season-spendings.js";

/**
 * Le contrôle du budget au passage d'une commande (`plan-stock.md`,
 * § 10.3 bis). La saison se verrouille d'abord : deux commandes passées
 * ensemble s'y confrontent l'une après l'autre, la seconde voit la première.
 */
@Injectable()
export class SeasonBudgetControl extends SeasonBudgetGate {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly budgets: OpenToBuyRepository,
    private readonly spendings: SeasonSpendings,
    private readonly acceptances: BudgetAcceptances,
    private readonly categories: CategoryNamesReader,
  ) {
    super();
  }

  async clear(order: PurchaseOrder): Promise<void> {
    if (order.seasonId === null) {
      return;
    }
    const season = await requireSeason(this.seasons, order.seasonId);
    season.assertActive();
    const budget = (await this.budgets.load(season.id)).toPersistence();
    const impacts = await this.spendings.impactOf(order, budget);
    const concerned = impacts.filter(needsAcceptance);
    if (concerned.length === 0) {
      return;
    }
    const acceptance = await this.acceptances.latestFor(order.id);
    if (acceptance === null) {
      throw await this.refusal(order, season.code, concerned);
    }
    if (!acceptance.covers(season.id, impacts)) {
      throw new BudgetAcceptanceOutdatedError(order.reference, season.code);
    }
  }

  private async refusal(
    order: PurchaseOrder,
    season: string,
    concerned: readonly OrderImpact[],
  ): Promise<Error> {
    const exceeded = concerned.filter(({ verdict }) => verdict === "exceeded");
    if (exceeded.length === 0) {
      const currencies = concerned.flatMap(({ uncounted }) =>
        uncounted.map(({ currencyCode }) => currencyCode),
      );
      return new SeasonBudgetUnknownError(order.reference, season, [...new Set(currencies)]);
    }
    const ids = exceeded.flatMap(({ categoryId }) => (categoryId === null ? [] : [categoryId]));
    const names = await this.categories.namesOf(ids);
    return new SeasonBudgetExceededError(
      order.reference,
      season,
      ids.map((id) => names.get(id) ?? { fr: id }),
    );
  }
}
