import type { PlanArrestChoice } from "../../domain/entities/plan-arrest-setting.js";

/** Choisir qui arrête le plan, et l'heure du secours (Production › Arrêt du plan). */
export class SetPlanArrestCommand {
  constructor(
    readonly choice: PlanArrestChoice,
    readonly staffUserId: string,
  ) {}
}
