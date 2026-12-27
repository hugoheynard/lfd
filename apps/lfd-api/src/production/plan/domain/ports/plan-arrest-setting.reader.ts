import type { PlanArrestSetting } from "../entities/plan-arrest-setting.js";

/**
 * Port de **lecture** de qui arrête le plan. `null` : personne ne l'a réglé —
 * l'appelant applique {@link PlanArrestSetting.defaults}.
 */
export abstract class PlanArrestSettingReader {
  abstract current(): Promise<PlanArrestSetting | null>;
}
