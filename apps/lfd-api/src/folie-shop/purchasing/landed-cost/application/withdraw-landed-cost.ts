import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SHIPMENT_FACTS } from "../../shipment/domain/shipment-facts.js";
import { LandedCostsRepository } from "../domain/ports/landed-costs.repository.js";
import { requireCosts, saveCosts } from "./landed-cost-support.js";

export class WithdrawLandedCostCommand {
  constructor(
    readonly shipmentId: string,
    readonly costId: string,
  ) {}
}

/**
 * Retire un frais saisi par erreur (`plan-stock.md`, § 4.5) : il reste écrit
 * et ne compte plus. Un montant faux se corrige en le retirant et en
 * ressaisissant le bon. Retirer deux fois ne fait rien.
 */
@CommandHandler(WithdrawLandedCostCommand)
export class WithdrawLandedCostHandler implements ICommandHandler<WithdrawLandedCostCommand, void> {
  constructor(
    private readonly costs: LandedCostsRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: WithdrawLandedCostCommand): Promise<void> {
    return this.uow.run(async () => {
      const costs = await requireCosts(this.costs, command.shipmentId);
      const withdrawn = costs.withdraw(command.costId, this.clock.now());
      if (withdrawn !== null) {
        await saveCosts(
          { costs: this.costs, journal: this.journal },
          costs,
          SHIPMENT_FACTS.costWithdrawn,
          withdrawn,
        );
      }
    });
  }
}
