import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockRevaluationDesk } from "../../../stock/channels/index.js";
import { SHIPMENT_FACTS } from "../../shipment/domain/shipment-facts.js";
import { LandedCostsRepository } from "../domain/ports/landed-costs.repository.js";
import type { AddLandedCostPayload } from "./add-landed-cost.js";
import { requireCosts, saveCosts } from "./landed-cost-support.js";

export class AddLateLandedCostCommand {
  constructor(
    readonly shipmentId: string,
    readonly payload: AddLandedCostPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Un conteneur porte des centaines de lignes : la transaction grandit avec lui. */
const REVALUATION_TIMEOUT_MS = 30_000;

/**
 * Ajoute un frais à un conteneur **réceptionné**, et rend son identifiant
 * (`plan-stock.md`, § 4.5). Le frais et la revalorisation du stock s'écrivent
 * ensemble ou pas du tout : le conteneur se verrouille d'abord, puis la valeur
 * des articles, que l'écriture au stock prend.
 */
@CommandHandler(AddLateLandedCostCommand)
export class AddLateLandedCostHandler implements ICommandHandler<AddLateLandedCostCommand, string> {
  constructor(
    private readonly costs: LandedCostsRepository,
    private readonly stock: StockRevaluationDesk,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: AddLateLandedCostCommand): Promise<string> {
    const { shipmentId, payload } = command;
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.landed-cost.add-late",
        subject: intentSubject("folie-shop-late-landed-cost", { shipmentId, ...payload }),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            const costs = await requireCosts(this.costs, shipmentId);
            const cost = costs.addLate({
              ...payload,
              id: this.ids.next(),
              addedAt: this.clock.now(),
            });
            await saveCosts(
              { costs: this.costs, journal: this.journal },
              costs,
              SHIPMENT_FACTS.lateCostAdded,
              cost,
            );
            await this.stock.addLateCost({
              costId: cost.id,
              shipmentId,
              amountCents: cost.amountCents,
              allocation: cost.allocation,
            });
            await seal(cost.id);
            return cost.id;
          },
          { timeoutMs: REVALUATION_TIMEOUT_MS },
        ),
    );
  }
}
