import type { SaleUnit } from "@lfd/money";

import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { GestureSupplement } from "../../../orders/supplement/domain/ports/gesture-supplements.reader.js";
import type { DeliveryNote, DeliveryNoteSource } from "../entities/delivery-note.js";
import { DeliveredOnGestureSupplementError } from "../errors/departing-gesture-errors.js";
import { wordingOf } from "./departing-gestures.js";

/**
 * **Ce qu'un complément « geste commercial » porte déjà ne revient pas sur le
 * bon d'origine** (`plan-geste-sur-le-bon.md`, § 4) — pur. Ces articles ont
 * quitté le bon pour leur complément : le bon les dit partis à zéro, et y
 * remettre la quantité commandée les facturerait deux fois.
 */

/** Les articles dont ce livré dépasse celui du bon remis. */
export function raisedOn(
  note: DeliveryNote,
  delivered: readonly DepartingQuantity[],
): readonly DepartingQuantity[] {
  const onNote = new Map<string, number>();
  for (const line of note.toState().lines) {
    onNote.set(line.sku, (onNote.get(line.sku) ?? 0) + line.quantity);
  }
  return delivered.filter(({ sku, quantity }) => quantity > (onNote.get(sku) ?? 0));
}

/**
 * Aucun article remonté ne dépasse, avec ce que ses compléments « geste »
 * portent, ce qui a été commandé. Un article qui ne remonte pas n'est pas
 * jugé : corriger une autre ligne reste possible.
 *
 * @param raised ce que rend {@link raisedOn}.
 * @throws {DeliveredOnGestureSupplementError}
 */
export function ensureNotOnGestureSupplements(
  order: DeliveryNoteSource,
  raised: readonly DepartingQuantity[],
  supplements: readonly GestureSupplement[],
): void {
  const wording = wordingOf(order);
  for (const { sku, quantity } of raised) {
    const holding = supplements.filter((one) => one.articles.some((line) => line.sku === sku));
    const held = holding
      .flatMap((one) => one.articles)
      .filter((line) => line.sku === sku)
      .reduce((sum, line) => sum + line.quantity, 0);
    const ordered = order.lines
      .filter((line) => line.sku === sku)
      .reduce((sum, line) => sum + line.quantity, 0);
    if (held > 0 && quantity + held > ordered) {
      throw new DeliveredOnGestureSupplementError(order.orderNumber, {
        article: wording.nameOf(sku),
        onSupplements: wording.quantityOf(sku, held),
        supplements: holding.map((one) => one.supplementOrderNumber).join(", "),
        max: wording.quantityOf(sku, Math.max(ordered - held, 0)),
      });
    }
  }
}

/** Les articles de ce bon partis sur un complément « geste » : l'article, combien, et où. */
export interface GesturedElsewhere {
  readonly sku: string;
  readonly saleUnit: SaleUnit;
  readonly quantity: number;
  readonly orderNumber: string;
}

/** Ce que les compléments « geste » de cette commande portent de ses articles. */
export function gesturedElsewhereOf(
  supplements: readonly GestureSupplement[],
  orderId: string,
): readonly GesturedElsewhere[] {
  return supplements
    .filter((one) => one.originOrderId === orderId)
    .flatMap((one) =>
      one.articles.map(({ sku, saleUnit, quantity }) => ({
        sku,
        saleUnit,
        quantity,
        orderNumber: one.supplementOrderNumber,
      })),
    );
}
