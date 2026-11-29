import type { SaleUnit } from "@lfd/money";

import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { DecidedDeparture } from "../../../orders/domain/ports/shortfall-decision.reader.js";
import type { DeliveryNote, DeliveryNoteSource } from "../entities/delivery-note.js";
import {
  DeliveredCorrectionRefusedError,
  DeliveredCorrectionUnchangedError,
  DeliveredInputInvalidError,
  type DeliveredInputProblem,
} from "../errors/delivered-correction-errors.js";
import { departingSourceOf } from "./departing-source.js";

/** Ce que l'auteur voit, et que le geste exige de retrouver : les deux totaux du bon. */
export interface DeliveredCorrectionSeen {
  readonly billableBeforeCents: number;
  readonly billableAfterCents: number;
}

/** Une ligne du bon, remise puis corrigée. */
export interface DeliveredCorrectionLine {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  readonly quantityBefore: number;
  readonly quantityAfter: number;
  readonly lineTotalBeforeCents: number;
  readonly lineTotalAfterCents: number;
}

/** L'issue d'une correction : `seen`, les lignes, et la source sur laquelle le bon se réécrit. */
export interface DeliveredCorrectionOutcome<T extends DeliveryNoteSource> {
  readonly billableBeforeCents: number;
  readonly billableAfterCents: number;
  readonly lines: readonly DeliveredCorrectionLine[];
  readonly source: T;
}

/**
 * **La saisie du livré, jugée contre la commande, avant tout calcul**
 * (`plan-pointage-avant-facture.md`, § 34) : chaque article de la commande
 * une fois et une seule, en entier positif ou nul, jamais au-delà de ce que
 * la commande porte. Un article oublié n'est pas « rien n'est parti » : il
 * est refusé. Rend le livré dans l'ordre des articles de la commande.
 *
 * @throws {DeliveredInputInvalidError}
 */
export function deliveredQuantitiesOf(
  order: DeliveryNoteSource,
  departing: readonly DepartingQuantity[],
): readonly DepartingQuantity[] {
  const ordered = new Map<string, number>();
  for (const line of order.lines) {
    ordered.set(line.sku, (ordered.get(line.sku) ?? 0) + line.quantity);
  }
  const given = new Map<string, number>();
  for (const { sku, quantity } of departing) {
    const problem = problemOf(sku, quantity, given, ordered.get(sku));
    if (problem !== null) {
      throw new DeliveredInputInvalidError(order.orderNumber, problem);
    }
    given.set(sku, quantity);
  }
  return [...ordered.keys()].map((sku) => {
    const quantity = given.get(sku);
    if (quantity === undefined) {
      throw new DeliveredInputInvalidError(order.orderNumber, { kind: "article_missing", sku });
    }
    return { sku, quantity };
  });
}

function problemOf(
  sku: string,
  quantity: number,
  given: ReadonlyMap<string, number>,
  ordered: number | undefined,
): DeliveredInputProblem | null {
  if (!Number.isInteger(quantity) || quantity < 0) {
    return { kind: "quantity_invalid", sku };
  }
  if (given.has(sku)) {
    return { kind: "article_twice", sku };
  }
  if (ordered === undefined) {
    return { kind: "article_unknown", sku };
  }
  return quantity > ordered ? { kind: "beyond_order", sku, ordered } : null;
}

/**
 * **Ce que la correction ferait du bon remis** — une seule fonction pour
 * l'aperçu et le geste (`plan-pointage-avant-facture.md`, §§ 33 et 34) : le
 * bon recomposé sur ce qui est vraiment parti par {@link departingSourceOf},
 * les arrondis mêmes du bon, et les deux totaux que `seen` compare.
 *
 * `order` est la commande telle quelle ; `correction` porte le livré déjà
 * jugé ({@link deliveredQuantitiesOf}) et les ajustements figés de la commande.
 *
 * @throws {DeliveredCorrectionRefusedError} rien ne serait parti.
 * @throws {DeliveredCorrectionUnchangedError} le bon dirait ce qu'il dit déjà.
 */
export function deliveredCorrectionOutcomeOf<T extends DeliveryNoteSource>(
  order: T,
  current: DeliveryNote,
  correction: DecidedDeparture,
): DeliveredCorrectionOutcome<T> {
  if (correction.departing.every((line) => line.quantity === 0)) {
    throw new DeliveredCorrectionRefusedError(order.orderNumber, { kind: "nothing_departed" });
  }
  const source = departingSourceOf(order, correction);
  if (current.matches(source)) {
    throw new DeliveredCorrectionUnchangedError(current.number);
  }
  const before = current.toState();
  return {
    billableBeforeCents: before.terms?.totalCents ?? 0,
    billableAfterCents: source.terms.totalCents,
    lines: source.lines.map((after, index) => {
      const was = before.lines[index];
      return {
        sku: after.sku,
        productName: after.productName,
        saleUnit: after.saleUnit,
        quantityBefore: was?.quantity ?? 0,
        quantityAfter: after.quantity,
        lineTotalBeforeCents: was?.lineTotalCents ?? 0,
        lineTotalAfterCents: after.lineTotalCents,
      };
    }),
    source,
  };
}

/** `seen` vu par l'auteur, et celui que le bon dirait aujourd'hui : les mêmes deux totaux ? */
export function sameDeliveredSeen(a: DeliveredCorrectionSeen, b: DeliveredCorrectionSeen): boolean {
  return (
    a.billableBeforeCents === b.billableBeforeCents && a.billableAfterCents === b.billableAfterCents
  );
}
