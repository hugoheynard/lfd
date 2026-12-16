import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockRevaluationDesk } from "../../../stock/channels/index.js";
import { SHIPMENT_FACTS } from "../../shipment/domain/shipment-facts.js";
import { LandedCostsRepository } from "../domain/ports/landed-costs.repository.js";
import { requireCosts, saveCosts } from "./landed-cost-support.js";

export class ReverseLateLandedCostCommand {
  constructor(
    readonly shipmentId: string,
    readonly costId: string,
    readonly reason: string,
  ) {}
}

/** Elle touche autant d'articles que l'original : la transaction grandit avec le conteneur. */
const REVERSAL_TIMEOUT_MS = 30_000;

/**
 * **Contre-passe un frais tardif saisi par erreur** (`plan-stock.md`, § 4.5) :
 * l'opposé de ce qu'il avait écrit s'écrit au stock et en écart, dans la même
 * transaction, le stock n'en rendant jamais plus qu'il n'en avait reçu.
 * Le conteneur se verrouille d'abord : lancée deux fois, une seule passe. Le
 * journal dit le geste, pas le motif : il peut citer un montant.
 */
@CommandHandler(ReverseLateLandedCostCommand)
export class ReverseLateLandedCostHandler implements ICommandHandler<
  ReverseLateLandedCostCommand,
  void
> {
  constructor(
    private readonly costs: LandedCostsRepository,
    private readonly stock: StockRevaluationDesk,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ shipmentId, costId, reason }: ReverseLateLandedCostCommand): Promise<void> {
    await this.uow.run(
      async () => {
        const costs = await requireCosts(this.costs, shipmentId);
        const cost = costs.reverseLate(costId, { reason, at: this.clock.now() });
        await saveCosts(
          { costs: this.costs, journal: this.journal },
          costs,
          SHIPMENT_FACTS.lateCostReversed,
          cost,
        );
        await this.stock.reverseLateCost({ costId, shipmentId });
      },
      { timeoutMs: REVERSAL_TIMEOUT_MS },
    );
  }
}
