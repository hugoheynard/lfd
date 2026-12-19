import { addDays, localToInstant } from "@lfd/contracts";

import {
  FiscalDayUnreadableError,
  FiscalPeriodReversedError,
  FiscalPeriodTooLongError,
} from "./fiscal-export-errors.js";

/** Une année bissextile tient : un exercice entier s'exporte d'un coup. */
export const FISCAL_PERIOD_MAX_DAYS = 366;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * **La période d'un export fiscal** (`plan-e5.md`, § 6.5) : des jours de
 * Paris, tous deux compris. Une vente s'y place par l'heure d'émission de son
 * billet d'origine, comparée à minuit de Paris — jamais à minuit UTC, qui
 * rangerait les ventes de la dernière heure dans le jour suivant.
 */
export class FiscalPeriod {
  private constructor(
    readonly from: string,
    readonly to: string,
    /** Minuit à Paris, le premier jour. */
    readonly startsAt: Date,
    /** Minuit à Paris, le lendemain du dernier jour : exclu. */
    readonly endsBefore: Date,
  ) {}

  /**
   * @param from `AAAA-MM-JJ`, la forme est vérifiée par la route.
   * @throws {FiscalPeriodReversedError} la fin précède le début.
   * @throws {FiscalPeriodTooLongError} plus de 366 jours.
   */
  static of(from: string, to: string): FiscalPeriod {
    const startsAt = midnight(from);
    const endsBefore = midnight(addDays(to, 1));
    const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
    if (days < 1) {
      throw new FiscalPeriodReversedError(from, to);
    }
    if (days > FISCAL_PERIOD_MAX_DAYS) {
      throw new FiscalPeriodTooLongError(days, FISCAL_PERIOD_MAX_DAYS);
    }
    return new FiscalPeriod(from, to, startsAt, endsBefore);
  }
}

/** @throws {FiscalDayUnreadableError} un jour que le calendrier ne connaît pas. */
function midnight(day: string): Date {
  // Minuit existe toujours à Paris : les changements d'heure tombent à 2 h et 3 h.
  const instant = localToInstant(day, "00:00");
  if (instant === null) {
    throw new FiscalDayUnreadableError(day);
  }
  return instant;
}
