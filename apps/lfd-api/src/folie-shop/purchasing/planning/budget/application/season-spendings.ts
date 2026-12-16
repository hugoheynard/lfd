import { Injectable } from "@nestjs/common";

import { VariantClassificationReader } from "../../../../catalogue/channels/index.js";
import { ReceivedValuesReader } from "../../../../stock/channels/index.js";
import type { PurchaseOrder } from "../../../purchase-order/domain/entities/purchase-order.js";
import type { OpenToBuySnapshot } from "../domain/entities/open-to-buy.js";
import { SeasonPurchasesReader } from "../domain/ports/season-purchases.reader.js";
import { orderImpacts, type OrderImpact } from "../domain/services/budget-board.js";
import {
  engagedByCategory,
  receivedByCategory,
  totalled,
  type CategorySpending,
} from "../domain/services/season-spending.js";

/**
 * **Ce qu'une saison a dépensé, lu une fois** (`plan-stock.md`, § 10.3 bis).
 * Hors d'un handler : la lecture du budget, l'effet d'une commande et le geste
 * qui la passe comptent la même chose. Un nombre de requêtes fixe.
 */
@Injectable()
export class SeasonSpendings {
  constructor(
    private readonly purchases: SeasonPurchasesReader,
    private readonly received: ReceivedValuesReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  /** @param exceptOrderId une commande à laisser de côté ; `null` : aucune. */
  async of(
    { seasonId, rates }: OpenToBuySnapshot,
    exceptOrderId: string | null = null,
  ): Promise<ReadonlyMap<string | null, CategorySpending>> {
    const items = await this.purchases.of(seasonId, exceptOrderId);
    const [values, categoryOf] = await Promise.all([
      this.received.receivedValuesOf(items.map(({ orderItemId }) => orderItemId)),
      this.categories(items.map(({ sku }) => sku)),
    ]);
    return totalled(
      engagedByCategory(
        items.map((item) => ({ ...item, pieces: item.awaitedPieces })),
        categoryOf,
        rates,
      ),
      receivedByCategory(
        items.map(({ orderItemId, sku }) => ({ sku, millicents: values.get(orderItemId) ?? 0n })),
        categoryOf,
      ),
    );
  }

  /** Ce que cette commande ajouterait à chaque catégorie qu'elle touche ; une ligne sans prix n'y est pas. */
  async impactOf(order: PurchaseOrder, budget: OpenToBuySnapshot): Promise<readonly OrderImpact[]> {
    const { currencyCode } = order;
    const items = order.lines.flatMap(({ unitPriceMinor, items: lineItems }) =>
      unitPriceMinor === null
        ? []
        : lineItems.map(({ sku, pieces }) => ({ sku, pieces, unitPriceMinor, currencyCode })),
    );
    const categoryOf = await this.categories(items.map(({ sku }) => sku));
    return orderImpacts(
      budget.budgets,
      await this.of(budget, order.id),
      engagedByCategory(items, categoryOf, budget.rates),
    );
  }

  private async categories(skus: readonly string[]): Promise<(sku: string) => string | null> {
    const known = await this.catalogue.classificationsOf([...new Set(skus)]);
    return (sku) => known.get(sku)?.categoryId ?? null;
  }
}
