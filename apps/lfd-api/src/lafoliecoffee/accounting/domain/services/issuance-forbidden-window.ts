import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";

import { BillingCycleBoundaryError } from "../errors/accounting-errors.js";
import type { ClosureSequence } from "./calendar-cycles.js";

/**
 * L'heure, la veille d'une clôture, à partir de laquelle une émission est
 * imminente : l'émission part à 23 h 55 (`PERIOD_INVOICE_TIME`), et la
 * marge couvre un passage rattrapé ou relancé à la main.
 */
export const ISSUANCE_WINDOW_OPENS_AT = "20:00";

/**
 * L'heure, le jour de la clôture, jusqu'à laquelle le lot qui suit l'émission
 * se prépare : le dépôt du prélèvement se fait avant 13 h 45.
 */
export const ISSUANCE_WINDOW_CLOSES_AT = "13:45";

/**
 * **Jusqu'à quand une émission, ou la préparation de son lot, interdit
 * d'écrire sur les pièces émises** (`plan-conversion-au-back-office.md`,
 * § 5) : de 20 h la veille d'une clôture à 13 h 45 le jour de la clôture,
 * heure de Paris, pour CHAQUE calendrier donné (une entité émettrice chacun).
 *
 * Rend la fin la plus tardive des fenêtres qui contiennent `now`, ou `null`.
 * Pur : l'instant et les calendriers sont donnés.
 *
 * @throws {BillingCycleBoundaryError} une heure de la fenêtre n'existe pas ce jour-là (jamais à Paris).
 */
export function issuanceForbiddenUntil(
  now: Date,
  calendars: readonly ClosureSequence[],
): Date | null {
  let until: Date | null = null;
  for (const calendar of calendars) {
    for (const closure of [calendar.lastClosureAtOrBefore(now), calendar.closureAfter(now)]) {
      const window = issuanceWindowOf(closure);
      const inside = window.opensAt <= now && now < window.closesAt;
      if (inside && (until === null || window.closesAt > until)) {
        until = window.closesAt;
      }
    }
  }
  return until;
}

/** La fenêtre d'une clôture : `[veille 20 h, jour 13 h 45[`, heure de Paris. */
export function issuanceWindowOf(closure: Date): {
  readonly opensAt: Date;
  readonly closesAt: Date;
} {
  const day = instantToLocal(closure).day;
  return {
    opensAt: parisInstant(addDays(day, -1), ISSUANCE_WINDOW_OPENS_AT),
    closesAt: parisInstant(day, ISSUANCE_WINDOW_CLOSES_AT),
  };
}

function parisInstant(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new BillingCycleBoundaryError(day, time);
  }
  return instant;
}
