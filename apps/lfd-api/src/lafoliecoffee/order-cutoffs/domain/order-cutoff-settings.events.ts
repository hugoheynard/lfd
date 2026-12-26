import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { JournalFact, JournaledEvent } from "../../../platform/journal/journal-fact.js";
import type { OrderCutoffSettingsState } from "./order-cutoff-settings.js";

/**
 * **Le fait du jour même** (§8.3). Il disait aussi l'interrupteur de l'heure
 * limite générale jusqu'au 2026-10-21 (retiré) ; les lignes d'avant gardent
 * `enabled`. Ouvrir le jour même change ce que la boutique propose : la
 * réclamation qui suit demande « depuis quand, et qui ». Rangé sous
 * `commandes` dans `activity-module.ts`.
 */
export const ORDER_CUTOFF_SETTINGS_FACTS = {
  updated: "order_cutoff_settings.updated",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/** Le sujet du fait : il n'y a qu'un réglage. */
export const ORDER_CUTOFF_SETTINGS_SUBJECT = "orders";

/** La charge dit l'état posé ET l'état remplacé. */
export class OrderCutoffSettingsUpdatedEvent implements JournaledEvent {
  constructor(
    readonly next: OrderCutoffSettingsState,
    readonly previous: OrderCutoffSettingsState,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ORDER_CUTOFF_SETTINGS_FACTS.updated,
      subjectType: "order_cutoff_settings",
      subjectId: ORDER_CUTOFF_SETTINGS_SUBJECT,
      payload: { ...stateOf(this.next), previous: stateOf(this.previous) },
    };
  }
}

/** L'état seul, sans rien d'autre que ses clés : la charge est stricte. */
function stateOf(state: OrderCutoffSettingsState): OrderCutoffSettingsState {
  return {
    sameDayAllowed: state.sameDayAllowed,
    resupplyCutoffTime: state.resupplyCutoffTime,
    pickupReminderDelayMinutes: state.pickupReminderDelayMinutes,
    delayWarningDelayMinutes: state.delayWarningDelayMinutes,
    lateToleranceMinutes: state.lateToleranceMinutes,
    sameDayPublicAllowed: state.sameDayPublicAllowed,
    sameDayPublicSelection: state.sameDayPublicSelection ?? null,
    sameDayProAllowed: state.sameDayProAllowed,
    sameDayProOnline: state.sameDayProOnline,
    sameDayProWithoutCredit: state.sameDayProWithoutCredit,
    shelfHoldMinutes: state.shelfHoldMinutes,
  };
}
