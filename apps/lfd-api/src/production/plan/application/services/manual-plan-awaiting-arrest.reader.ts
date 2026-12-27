import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { PlanAwaitingArrestReader } from "../../../channels/commerce/plan-awaiting-arrest.reader.js";
import { planStopsAt, ProductionDayStatusReader, ServiceDay } from "../../../day/index.js";
import { PlanArrestSettingReader } from "../../domain/ports/plan-arrest-setting.reader.js";
import { ProductionSettingsReader } from "../../domain/ports/production-settings.reader.js";
import { acceptsStaffEntry, planFallbackAt } from "../../domain/services/manual-arrest.js";
import { PlanStopRules } from "./plan-stop-rules.js";

/**
 * La réponse du fournil à {@link PlanAwaitingArrestReader}. Le mode se lit seul,
 * d'abord : en automatique, la question ne coûte que cette lecture.
 */
@Injectable()
export class ManualPlanAwaitingArrestReader extends PlanAwaitingArrestReader {
  constructor(
    private readonly arrest: PlanArrestSettingReader,
    private readonly stopRules: PlanStopRules,
    private readonly settings: ProductionSettingsReader,
    private readonly status: ProductionDayStatusReader,
    private readonly clock: Clock,
  ) {
    super();
  }

  async awaitsManualArrest(day: string): Promise<boolean> {
    const fallback = (await this.arrest.current())?.fallback ?? null;
    if (fallback === null) {
      return false;
    }
    const [rules, closedDays, isPlanClosed] = await Promise.all([
      this.stopRules.rules(),
      this.settings.closedDaysFrom(day),
      this.status.isClosed(ServiceDay.of(day)),
    ]);
    const closesAt = planStopsAt(rules, day);
    return acceptsStaffEntry(
      {
        isClosedDay: closedDays.includes(day),
        isPlanClosed,
        fallbackAt: planFallbackAt(fallback, day, closesAt),
      },
      this.clock.now(),
    );
  }
}
