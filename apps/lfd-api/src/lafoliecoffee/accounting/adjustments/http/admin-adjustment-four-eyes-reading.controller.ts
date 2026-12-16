import { type AdjustmentFourEyesView } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { GetAdjustmentFourEyesQuery } from "../application/queries/get-adjustment-four-eyes.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Lire la validation à quatre yeux depuis un geste de rattrapage** — sous
 * `b2b_accounting_adjustments`, le droit de qui fait le geste. Le réglage se
 * change sous `b2b_accounting` (`AdminAdjustmentFourEyesController`), mais
 * celui qui corrige un bon doit savoir s'il **applique** ou s'il **propose** :
 * sans cette lecture, son bouton dirait « Proposer » alors que le serveur
 * appliquerait. Même requête, autre surface.
 */
@Controller("admin/accounting/adjustments/four-eyes")
@AdminSurface("b2b_accounting_adjustments")
export class AdminAdjustmentFourEyesReadingController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Si les rattrapages demandent une validation à deux, vu de l'écran de rattrapage")
  read(): Promise<AdjustmentFourEyesView> {
    return this.queries.execute<GetAdjustmentFourEyesQuery, AdjustmentFourEyesView>(
      new GetAdjustmentFourEyesQuery(),
    );
  }
}
