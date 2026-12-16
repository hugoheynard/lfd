import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { CategoryNamesReader } from "../../../../catalogue/channels/index.js";
import {
  inscribeOnOrder,
  requireOrder,
} from "../../../purchase-order/application/purchase-order-support.js";
import { PurchaseOrderRepository } from "../../../purchase-order/domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../../../purchase-order/domain/purchase-order-facts.js";
import { requireSeason } from "../../season/application/season-support.js";
import { SeasonRepository } from "../../season/domain/ports/season.repository.js";
import { BudgetAcceptance, type SeenCategory } from "../domain/entities/budget-acceptance.js";
import { NothingToAcceptError, OrderNotAcceptableError } from "../domain/errors/budget-errors.js";
import { BudgetAcceptances } from "../domain/ports/budget-acceptances.js";
import { OpenToBuyRepository } from "../domain/ports/open-to-buy.repository.js";
import { SeasonSpendings } from "./season-spendings.js";

export class AcceptOrderBudgetCommand {
  constructor(
    readonly orderId: string,
    /** Ce que l'écran montrait, catégorie par catégorie. */
    readonly seen: readonly SeenCategory[],
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Accepte qu'un brouillon dépasse le budget de sa saison, ou qu'on ne puisse
 * pas le dire (`plan-stock.md`, § 10.3 bis), et fige ce qui est accepté. Sous
 * le droit de la valeur : on n'accepte que ce qu'on a le droit de voir. Un
 * accord qui couvre déjà la situation ne se redonne pas.
 *
 * L'envoi dit ce que l'écran montrait : si la situation a empiré depuis, rien
 * n'est accepté et l'écran se relit. La clé d'intention tient en plus qu'un
 * envoi rejoué plus tard n'accepte rien de neuf.
 *
 * La commande puis la saison se verrouillent, dans l'ordre du passage.
 *
 * @throws {OrderNotAcceptableError | NothingToAcceptError | SeasonArchivedError}
 * @throws {BudgetMovedSinceReadError} c'est pire que ce qui a été lu.
 */
@CommandHandler(AcceptOrderBudgetCommand)
export class AcceptOrderBudgetHandler implements ICommandHandler<AcceptOrderBudgetCommand, void> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly seasons: SeasonRepository,
    private readonly budgets: OpenToBuyRepository,
    private readonly spendings: SeasonSpendings,
    private readonly acceptances: BudgetAcceptances,
    private readonly categories: CategoryNamesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ orderId, seen, staffUserId, intentKey }: AcceptOrderBudgetCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.order-budget.accept",
        subject: intentSubject("folie-shop-order-budget", { orderId, seen }),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          await this.accept(orderId, seen, staffUserId);
          await seal();
        }),
    );
  }

  private async accept(
    orderId: string,
    seen: readonly SeenCategory[],
    staffUserId: string,
  ): Promise<void> {
    const order = await requireOrder(this.orders, orderId);
    if (order.status !== "draft") {
      throw new OrderNotAcceptableError(order.reference);
    }
    if (order.seasonId === null) {
      throw new NothingToAcceptError(order.reference);
    }
    const season = await requireSeason(this.seasons, order.seasonId);
    season.assertActive();
    const budget = (await this.budgets.load(season.id)).toPersistence();
    const impacts = await this.spendings.impactOf(order, budget);
    const acceptance = BudgetAcceptance.give(
      {
        ...{ id: this.ids.next(), orderId, orderReference: order.reference },
        ...{
          seasonId: season.id,
          seasonCode: season.code,
          acceptedBy: staffUserId,
          acceptedAt: this.clock.now(),
        },
      },
      impacts,
      seen,
    );
    if ((await this.acceptances.latestFor(orderId))?.covers(season.id, impacts) === true) {
      return;
    }
    await this.acceptances.record(acceptance);
    const ids = acceptance.toPersistence().categories.map(({ categoryId }) => categoryId);
    const names = await this.categories.namesOf(ids);
    await inscribeOnOrder(this.journal, order, PURCHASE_ORDER_FACTS.budgetOverrunAccepted, {
      seasonId: season.id,
      season: season.code,
      categories: ids.map((id) => names.get(id)?.fr ?? id),
    });
  }
}
