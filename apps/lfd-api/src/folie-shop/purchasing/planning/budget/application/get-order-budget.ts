import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CategoryNamesReader, type LocalizedText } from "../../../../catalogue/channels/index.js";
import { requireOrder } from "../../../purchase-order/application/purchase-order-support.js";
import { PurchaseOrderRepository } from "../../../purchase-order/domain/ports/purchase-order.repository.js";
import { SeasonNotFoundError } from "../../season/domain/errors/season-errors.js";
import { SeasonReader } from "../../season/domain/ports/season.reader.js";
import type { AcceptedCategory } from "../domain/entities/budget-acceptance.js";
import { BudgetAcceptances } from "../domain/ports/budget-acceptances.js";
import { OpenToBuyRepository } from "../domain/ports/open-to-buy.repository.js";
import { needsAcceptance, type OrderImpact } from "../domain/services/budget-board.js";
import { SeasonSpendings } from "./season-spendings.js";

export interface OrderBudgetView {
  readonly orderId: string;
  readonly reference: string;
  /** `null` : la commande ne sert aucune saison, rien ne la compare. */
  readonly season: { readonly id: string; readonly code: string } | null;
  /** Les lignes sans prix : elles manquent à tous les montants. */
  readonly unpricedLines: number;
  readonly categories: readonly Named<OrderImpact>[];
  /** C'est un brouillon qui demande un accord, et aucun ne le couvre. */
  readonly acceptanceNeeded: boolean;
  /** Le dernier accord donné ; `null` : aucun. */
  readonly acceptance: OrderAcceptanceView | null;
}

export interface OrderAcceptanceView {
  readonly acceptedAt: Date;
  /** Couvre-t-il encore le brouillon ? `null` une fois la commande passée ou annulée. */
  readonly covers: boolean | null;
  /** Ce qui a été accepté, figé ce jour-là. */
  readonly categories: readonly Named<AcceptedCategory>[];
}

type Named<T> = T & { readonly categoryName: LocalizedText | null };

export class GetOrderBudgetQuery {
  constructor(readonly orderId: string) {}
}

/**
 * **Ce qu'une commande fait au budget de sa saison**, en montants
 * (`plan-stock.md`, § 10.3 bis) : de quoi décider avant de la passer. Une
 * commande déjà passée se compare au reste de la saison, sans elle.
 */
@QueryHandler(GetOrderBudgetQuery)
export class GetOrderBudgetHandler implements IQueryHandler<GetOrderBudgetQuery, OrderBudgetView> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly seasons: SeasonReader,
    private readonly budgets: OpenToBuyRepository,
    private readonly spendings: SeasonSpendings,
    private readonly acceptances: BudgetAcceptances,
    private readonly categories: CategoryNamesReader,
  ) {}

  async execute({ orderId }: GetOrderBudgetQuery): Promise<OrderBudgetView> {
    const order = await requireOrder(this.orders, orderId);
    const head = {
      orderId,
      reference: order.reference,
      unpricedLines: order.lines.filter(({ unitPriceMinor }) => unitPriceMinor === null).length,
    };
    if (order.seasonId === null) {
      return { ...head, season: null, categories: [], acceptanceNeeded: false, acceptance: null };
    }
    const season = await this.seasons.one(order.seasonId);
    if (season === null) {
      throw new SeasonNotFoundError(order.seasonId);
    }
    const budget = (await this.budgets.load(season.id)).toPersistence();
    const impacts = await this.spendings.impactOf(order, budget);
    const given = await this.acceptances.latestFor(orderId);
    const accepted = given?.toPersistence();
    const names = await this.categories.namesOf(
      [...impacts, ...(accepted?.categories ?? [])].flatMap(({ categoryId }) =>
        categoryId === null ? [] : [categoryId],
      ),
    );
    const name = <T extends { readonly categoryId: string | null }>(one: T): Named<T> => ({
      ...one,
      categoryName: names.get(one.categoryId ?? "") ?? null,
    });
    const draft = order.status === "draft";
    const covered = given?.covers(season.id, impacts) ?? false;
    return {
      ...head,
      season: { id: season.id, code: season.code },
      categories: impacts.map(name),
      acceptanceNeeded: draft && impacts.some(needsAcceptance) && !covered,
      acceptance:
        accepted === undefined
          ? null
          : {
              acceptedAt: accepted.acceptedAt,
              covers: draft ? covered : null,
              categories: accepted.categories.map(name),
            },
    };
  }
}
