import { addDays } from "@lfd/contracts";
import { type ProductionForecastDayState } from "@lfd/backoffice-contracts";

import {
  attemptNeedsHand,
  closeDue,
  closesOnItsOwnDay,
  type AttemptTrace,
} from "./auto-close-round.js";

/** Ce qu'on sait d'une colonne du prévisionnel pour dire son état. */
export interface ForecastDayFacts {
  /** `AAAA-MM-JJ`. */
  readonly date: string;
  /** Le plan de la journée est arrêté. */
  readonly planClosed: boolean;
  readonly orderCount: number;
  /** Un jour fermé du fournil (A1, Q6). */
  readonly isClosedDay: boolean;
  /** La tentative automatique tracée pour cette journée, ou `null`. */
  readonly attempt: AttemptTrace | null;
  /** L'instant où son plan s'arrête tout seul (`planClosesAt`), ou `null`. */
  readonly closesAt: Date | null;
  /** Présent en mode manuel : c'est le secours, pas l'heure, qui met en retard. */
  readonly manual?: ManualForecastFacts | undefined;
}

/** Ce que le mode manuel ajoute à une colonne. */
export interface ManualForecastFacts {
  /** L'instant du secours (`planFallbackAt`), ou `null` : aucune heure limite. */
  readonly fallbackAt: Date | null;
  /** La journée porte des réassorts pour demain : seuls, ils s'arrêtent aussi. */
  readonly hasResupplies: boolean;
}

/** L'instant de la maison auquel l'état est dit. */
export interface HouseMoment {
  /** Aujourd'hui, `AAAA-MM-JJ`, à l'heure de Paris. */
  readonly today: string;
  readonly now: Date;
}

/**
 * **L'état d'une journée du prévisionnel** (plan `arret-du-plan.md`, §5,
 * lot A3), dans cet ordre de priorité :
 *
 * 1. `past` — avant aujourd'hui ;
 * 2. `closed` — plan arrêté ;
 * 3. `overdue` — en retard : l'arrêt automatique a échoué ou est resté en
 *    suspens (Q8) ; aujourd'hui non arrêté avec des commandes (S4), sauf si
 *    son arrêt automatique tombe aujourd'hui et n'est pas encore passé ;
 *    demain non arrêté, non vide, non fermé, son arrêt automatique passé ;
 * 4. `closedDay` — jour fermé du fournil ;
 * 5. `open` — le reste.
 *
 * En mode manuel, rien n'est en retard avant l'arrêt de secours : le plan
 * attend une personne, et la colonne le dit autrement (`manualArrest`).
 *
 * Les seuils sont ceux du tour (A2) — `closeDue`, `attemptNeedsHand` —, pas une copie : l'écran et la cloche ne peuvent pas
 * dire deux choses différentes de la même journée.
 */
export function forecastDayState(
  facts: ForecastDayFacts,
  moment: HouseMoment,
): ProductionForecastDayState {
  if (facts.date < moment.today) {
    return "past";
  }
  if (facts.planClosed) {
    return "closed";
  }
  if (overdue(facts, moment)) {
    return "overdue";
  }
  return facts.isClosedDay ? "closedDay" : "open";
}

function overdue(facts: ForecastDayFacts, moment: HouseMoment): boolean {
  const { manual } = facts;
  if (manual === undefined || manual.fallbackAt === null) {
    return overdueAfter(facts.closesAt, facts.orderCount > 0, facts, moment);
  }
  return (
    closeDue(manual.fallbackAt, moment.now) &&
    overdueAfter(manual.fallbackAt, facts.orderCount > 0 || manual.hasResupplies, facts, moment)
  );
}

/** `stopsAt` : l'instant après lequel le plan devrait être arrêté. */
function overdueAfter(
  stopsAt: Date | null,
  hasDemand: boolean,
  facts: ForecastDayFacts,
  moment: HouseMoment,
): boolean {
  if (facts.attempt !== null && attemptNeedsHand(facts.attempt, moment.now)) {
    return true;
  }
  if (facts.date === moment.today && !closesOnItsOwnDay(stopsAt, moment.today)) {
    return hasDemand;
  }
  if (facts.date === moment.today || facts.date === addDays(moment.today, 1)) {
    return !facts.isClosedDay && hasDemand && closeDue(stopsAt, moment.now);
  }
  return false;
}
