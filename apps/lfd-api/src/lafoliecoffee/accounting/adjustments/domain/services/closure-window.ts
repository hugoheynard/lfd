import type { InvoicingCalendar } from "../../../domain/services/invoicing-calendar.js";

/** Les clôtures d'une fenêtre, et si la fenêtre en comptait davantage. */
export interface ClosureWindow {
  readonly closures: readonly Date[];
  readonly truncated: boolean;
}

/**
 * Au-delà, une clôture suivante du payeur n'est pas cherchée plus loin : un
 * payeur mensuel parmi des hebdomadaires la trouve en cinq pas au plus.
 */
const NEXT_CLOSURE_STEPS = 64;

/**
 * **Les clôtures de l'entité dans `[from, to[`**, la plus ancienne d'abord,
 * au plus `max` (`plan-pointage-avant-facture.md`, § 28, B1). Lues au
 * calendrier même de l'émission et du pilote (`InvoicingCalendar`, avancé par
 * `closureAfter`) : la page ne liste jamais une clôture que l'émission ne
 * tenterait pas.
 */
export function closuresInWindow(
  calendar: InvoicingCalendar,
  from: Date,
  to: Date,
  max: number,
): ClosureWindow {
  const closures: Date[] = [];
  let cursor = calendar.closureAfter(new Date(from.getTime() - 1));
  while (cursor.getTime() < to.getTime()) {
    if (closures.length === max) {
      return { closures, truncated: true };
    }
    closures.push(cursor);
    cursor = calendar.closureAfter(cursor);
  }
  return { closures, truncated: false };
}

/**
 * **La clôture suivante de ce payeur**, strictement après `closesAt` — celle
 * dont la facture prendrait les bons d'une facture retenue qu'on n'aurait pas
 * émise avant elle. `null` si elle n'est pas trouvée en
 * {@link NEXT_CLOSURE_STEPS} clôtures du calendrier.
 */
export function nextPayerClosure(
  calendar: InvoicingCalendar,
  payerId: string,
  closesAt: Date,
): Date | null {
  let cursor = calendar.closureAfter(closesAt);
  for (let step = 0; step < NEXT_CLOSURE_STEPS; step += 1) {
    if (calendar.closesFor(payerId, cursor)) {
      return cursor;
    }
    cursor = calendar.closureAfter(cursor);
  }
  return null;
}
