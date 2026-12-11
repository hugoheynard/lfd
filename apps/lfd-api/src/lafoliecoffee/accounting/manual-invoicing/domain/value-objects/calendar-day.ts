import { InvalidManualInvoicingReferenceError } from "../errors/manual-invoicing-reference-errors.js";

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * Juge qu'un jour s'écrit `AAAA-MM-JJ` et existe au calendrier. Le jour
 * reste une chaîne : comparées entre elles, deux dates de cette forme
 * s'ordonnent comme le calendrier.
 *
 * @throws {InvalidManualInvoicingReferenceError} forme ou jour impossible.
 */
export function assertCalendarDay(subject: string, day: string): string {
  const parsed = DAY_PATTERN.test(day) ? new Date(`${day}T00:00:00.000Z`) : null;
  if (
    parsed === null ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== day
  ) {
    throw new InvalidManualInvoicingReferenceError(
      subject,
      `« ${day} » n'est pas une date : saisir un jour du calendrier (AAAA-MM-JJ).`,
    );
  }
  return day;
}
