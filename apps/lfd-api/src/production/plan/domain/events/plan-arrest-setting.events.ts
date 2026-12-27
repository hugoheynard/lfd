import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import type { PlanArrestChoice, PlanArrestSetting } from "../entities/plan-arrest-setting.js";

/**
 * **Le fait de l'arrêt du plan.** La ligne ne garde que le dernier état ; le
 * journal est la seule mémoire de qui l'a changé.
 */
export const PLAN_ARREST_SETTING_FACTS = {
  updated: "production_plan_arrest_setting.updated",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/** La charge dit l'état posé ET l'état remplacé, défaut compris. */
export class PlanArrestSettingUpdatedEvent implements JournaledEvent {
  constructor(
    readonly next: PlanArrestSetting,
    readonly previous: PlanArrestSetting,
  ) {}

  journalFact(): JournalFact {
    return {
      type: PLAN_ARREST_SETTING_FACTS.updated,
      subjectType: "production_plan_arrest_setting",
      subjectId: "house",
      payload: { arrest: chargeOf(this.next.choice), previous: chargeOf(this.previous.choice) },
    };
  }
}

function chargeOf(choice: PlanArrestChoice) {
  return choice.mode === "automatic"
    ? { mode: choice.mode }
    : { mode: choice.mode, fallback: { ...choice.fallback } };
}
