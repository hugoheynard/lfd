import { addDays, localToInstant } from "@lfd/contracts";

import type { PlanArrestFallback } from "../entities/plan-arrest-setting.js";
import {
  attemptStalled,
  type AttemptTrace,
  closeDue,
  type CloseStep,
  type PendingDayState,
} from "./auto-close-round.js";

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * **L'instant de l'arrêt de secours** du plan de `day` : la plus tardive de
 * l'heure posée et de l'instant d'arrêt `closesAt`. Repousser l'heure limite
 * repousse donc le secours, jamais d'un jour.
 *
 * Une heure qui n'existe pas ce jour-là (passage à l'heure d'été) se lit une
 * heure plus tard. `null` : aucune heure n'arrête le plan, il n'y a pas de
 * secours.
 *
 * 🔴 Le seul calcul du secours : le tour, la saisie de l'équipe et le
 * prévisionnel passent par lui.
 */
export function planFallbackAt(
  fallback: PlanArrestFallback,
  day: string,
  closesAt: Date | null,
): Date | null {
  if (closesAt === null) {
    return null;
  }
  const posed = posedInstant(fallback, day);
  return posed !== null && posed.getTime() > closesAt.getTime() ? posed : closesAt;
}

function posedInstant(fallback: PlanArrestFallback, day: string): Date | null {
  const date = addDays(day, -fallback.daysBefore);
  const instant = localToInstant(date, fallback.time);
  if (instant !== null) {
    return instant;
  }
  // L'heure sautée : autant de temps écoulé depuis minuit la lit une heure plus tard.
  const midnight = localToInstant(date, "00:00");
  const [hours = 0, minutes = 0] = fallback.time.split(":").map(Number);
  return midnight === null
    ? null
    : new Date(midnight.getTime() + hours * HOUR_MS + minutes * MINUTE_MS);
}

/** Ce qu'il faut savoir d'une journée pour dire si son plan attend une personne. */
export interface ManualArrestFacts {
  readonly isClosedDay: boolean;
  readonly isPlanClosed: boolean;
  readonly closesAt: Date | null;
  readonly fallbackAt: Date | null;
}

/**
 * **Ce plan attend-il un arrêt à la main ?** — en mode manuel : l'heure d'arrêt
 * est passée et le secours n'a pas encore sonné. Cette dernière borne ferme les
 * journées passées.
 */
export function awaitsManualArrest(facts: ManualArrestFacts, now: Date): boolean {
  return (
    !facts.isClosedDay &&
    !facts.isPlanClosed &&
    closeDue(facts.closesAt, now) &&
    !closeDue(facts.fallbackAt, now)
  );
}

/**
 * **Ce plan reçoit-il encore la saisie de l'équipe ?** — en mode manuel, plan
 * ouvert, jusqu'au secours. Sans regarder l'heure d'arrêt : elle peut suivre
 * l'heure limite des clients (rattrapage, heure du réassort), et l'équipe ne
 * doit pas être refusée entre les deux.
 */
export function acceptsStaffEntry(facts: Omit<ManualArrestFacts, "closesAt">, now: Date): boolean {
  return (
    !facts.isClosedDay &&
    !facts.isPlanClosed &&
    facts.fallbackAt !== null &&
    !closeDue(facts.fallbackAt, now)
  );
}

/**
 * Les pas propres au mode manuel :
 * - `alert_awaiting` : l'heure est passée, prévenir que le plan attend ;
 * - `attempt_fallback` : le secours a sonné, tenter l'arrêt une fois ;
 * - `alert_reopened` : le secours a sonné sur une journée rouverte — il ne la
 *   reprend pas, on prévient.
 */
export type ManualCloseStep =
  Exclude<CloseStep, "attempt_close"> | "alert_awaiting" | "attempt_fallback" | "alert_reopened";

/** Le pas du tour en mode manuel : `fallbackAt` vient de {@link planFallbackAt}. */
export function manualCloseStep(
  closesAt: Date | null,
  fallbackAt: Date,
  now: Date,
  day: PendingDayState,
): ManualCloseStep {
  if (day.isClosedDay || day.isPlanClosed) {
    return "nothing";
  }
  if (day.attempt !== null && attemptStalled(day.attempt, now)) {
    return "alert_stalled";
  }
  if (awaitsManualArrest({ ...day, closesAt, fallbackAt }, now)) {
    // Une tentative échouée a déjà sonné ; une tentative en cours n'attend personne.
    return day.attempt === null || day.attempt.outcome === "empty" || day.reopenedAt !== null
      ? "alert_awaiting"
      : "nothing";
  }
  if (!closeDue(fallbackAt, now)) {
    return "nothing";
  }
  if (day.reopenedAt !== null) {
    return "alert_reopened";
  }
  return day.attempt === null || emptyBefore(day.attempt, fallbackAt)
    ? "attempt_fallback"
    : "nothing";
}

/**
 * Une tentative qui n'avait rien trouvé AVANT le secours se reprend : des
 * commandes ont pu arriver depuis. Le secours lui-même, resté vide, ne se
 * reprend pas : le tour retenterait toutes les cinq minutes.
 */
function emptyBefore(attempt: AttemptTrace, fallbackAt: Date): boolean {
  return attempt.outcome === "empty" && attempt.attemptedAt.getTime() < fallbackAt.getTime();
}
