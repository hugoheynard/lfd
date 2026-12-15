import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SHIPMENT_FACTS } from "../../shipment/domain/shipment-facts.js";
import type { LandedCostInput } from "../domain/entities/landed-costs.js";
import { LandedCostsRepository } from "../domain/ports/landed-costs.repository.js";
import { requireCosts, saveCosts } from "./landed-cost-support.js";

export type AddLandedCostPayload = Omit<LandedCostInput, "id" | "addedAt">;

export class AddLandedCostCommand {
  constructor(
    readonly shipmentId: string,
    readonly payload: AddLandedCostPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ajoute un frais d'approche à un conteneur pas encore réceptionné, et rend
 * son identifiant (`plan-stock.md`, § 4.5). Deux factures identiques sont
 * deux frais : c'est la clé d'intention qui reconnaît un double clic.
 */
@CommandHandler(AddLandedCostCommand)
export class AddLandedCostHandler implements ICommandHandler<AddLandedCostCommand, string> {
  constructor(
    private readonly costs: LandedCostsRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: AddLandedCostCommand): Promise<string> {
    const { shipmentId, payload } = command;
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.landed-cost.add",
        subject: intentSubject("folie-shop-landed-cost", { shipmentId, ...payload }),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const costs = await requireCosts(this.costs, shipmentId);
          const cost = costs.add({ ...payload, id: this.ids.next(), addedAt: this.clock.now() });
          await saveCosts(
            { costs: this.costs, journal: this.journal },
            costs,
            SHIPMENT_FACTS.costAdded,
            cost,
          );
          await seal(cost.id);
          return cost.id;
        }),
    );
  }
}
