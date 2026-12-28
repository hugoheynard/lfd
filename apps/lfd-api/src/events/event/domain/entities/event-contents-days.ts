import { EventPeriodLeavesOutError } from "../errors/event-errors.js";
import type { EventPeriod } from "../value-objects/event-period.js";
import type { EventOrderBook } from "./event-order-book.js";
import type { FunctionSheetBook } from "./function-sheet-book.js";

/**
 * **Ce que deviennent les commandes et les fiches quand l'événement change de
 * jours.** Même durée : elles se décalent avec lui. Autre durée : chacune garde son
 * jour, et une période qui en laisserait une dehors se refuse.
 *
 * @throws {EventPeriodLeavesOutError} une commande ou une fiche resterait dehors.
 */
export function moveEventContents(
  from: EventPeriod,
  to: EventPeriod,
  orders: EventOrderBook,
  sheets: FunctionSheetBook,
): void {
  if (to.hasSameLengthAs(from)) {
    const days = to.start.daysSince(from.start);
    sheets.shift(days);
    orders.shift(days);
    return;
  }
  const leftOut = [
    ...orders.active.filter((order) => !to.includes(order.day)).map(({ name }) => name),
    ...sheets.all
      .filter((sheet) => sheet.isActive && !to.includes(sheet.day))
      .map(({ fileName }) => fileName),
  ];
  if (leftOut.length > 0) {
    throw new EventPeriodLeavesOutError(leftOut.map((name) => `« ${name} »`));
  }
}
