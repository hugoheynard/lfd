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
import type { OrderOfferedValue } from "../../../orders/domain/value-objects/order-offer.js";
import type { DeliveryNoteLineState } from "../value-objects/delivery-note-line.js";
import { departingSourceOf } from "./departing-source.js";
import { offeredDepartureOf } from "./offered-departure.js";

/** Ce que l'auteur voit, et que le geste exige de retrouver : les deux totaux du bon. */
export interface DeliveredCorrectionSeen {
  readonly billableBeforeCents: number;
  readonly billableAfterCents: number;
}

/** Un article du bon, remis puis corrigé : toutes ses lignes sommées, gestes compris. */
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
  /**
   * Ce que vaut ce qui est parti, pour une commande offerte ou interne : la
   * valeur offerte que la commande garde. `null` pour une commande qui paie.
   */
  readonly offeredValue: OrderOfferedValue | null;
  /**
   * Ce que valait le bon remis, au même calcul que {@link offeredValue} : le
   * livré du bon remis recomposé, avant l'offre. L'écran compare les deux sans
   * que l'écart tienne à autre chose que la correction. `null` pour une
   * commande qui paie.
   */
  readonly offeredValueBefore: OrderOfferedValue | null;
}

/**
 * **La saisie du livré, jugée contre la commande, avant tout calcul**
 * (`le-pointage-et-les-rattrapages.md`) : chaque article de la commande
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
 * l'aperçu et le geste (`le-pointage-et-les-rattrapages.md`) : le
 * bon recomposé sur ce qui est vraiment parti par {@link departingSourceOf},
 * les arrondis mêmes du bon, et les deux totaux que `seen` compare.
 *
 * `order` est la commande telle quelle ; `correction` porte le livré déjà
 * jugé ({@link deliveredQuantitiesOf}) et les ajustements figés de la commande.
 * `offered` : la commande est offerte ou interne — le bon recomposé reste à
 * zéro ({@link offeredDepartureOf}) et l'issue porte la valeur offerte.
 *
 * @throws {DeliveredCorrectionRefusedError} rien ne serait parti.
 * @throws {DeliveredCorrectionUnchangedError} le bon dirait ce qu'il dit déjà.
 */
export function deliveredCorrectionOutcomeOf<T extends DeliveryNoteSource>(
  order: T,
  current: DeliveryNote,
  correction: DecidedDeparture,
  offered = false,
): DeliveredCorrectionOutcome<T> {
  if (correction.departing.every((line) => line.quantity === 0)) {
    throw new DeliveredCorrectionRefusedError(order.orderNumber, { kind: "nothing_departed" });
  }
  const recomposed = departingSourceOf(order, correction);
  const offer = offered ? offeredDepartureOf(recomposed) : null;
  const source = offer === null ? recomposed : offer.source;
  const offeredValue = offer === null ? null : offer.value;
  const offeredValueBefore = offered
    ? offeredDepartureOf(
        departingSourceOf(order, { ...correction, departing: handedOverOf(current) }),
      ).value
    : null;
  if (current.matches(source)) {
    throw new DeliveredCorrectionUnchangedError(current.number);
  }
  const before = current.toState();
  return {
    billableBeforeCents: before.terms?.totalCents ?? 0,
    billableAfterCents: source.terms.totalCents,
    lines: correctionLinesOf(before.lines, source.lines),
    source,
    offeredValue,
    offeredValueBefore,
  };
}

/**
 * Avant et après, **un article à la fois** : un geste commercial découpe sa
 * ligne, et un livré corrigé peut changer le nombre de lignes — comparer par
 * rang prêterait à un article la quantité d'un autre.
 */
function correctionLinesOf(
  before: readonly DeliveryNoteLineState[],
  after: readonly DeliveryNoteLineState[],
): readonly DeliveredCorrectionLine[] {
  const articles = new Map(after.map((line) => [line.sku, line]));
  const sumOf = (
    lines: readonly DeliveryNoteLineState[],
    sku: string,
    read: (line: DeliveryNoteLineState) => number,
  ): number => lines.filter((line) => line.sku === sku).reduce((sum, line) => sum + read(line), 0);
  return [...articles.values()].map(({ sku, productName, saleUnit }) => ({
    sku,
    productName,
    saleUnit,
    quantityBefore: sumOf(before, sku, (line) => line.quantity),
    quantityAfter: sumOf(after, sku, (line) => line.quantity),
    lineTotalBeforeCents: sumOf(before, sku, (line) => line.lineTotalCents),
    lineTotalAfterCents: sumOf(after, sku, (line) => line.lineTotalCents),
  }));
}

/** Le livré que le bon remis dit, article par article. */
function handedOverOf(note: DeliveryNote): readonly DepartingQuantity[] {
  const quantities = new Map<string, number>();
  for (const line of note.toState().lines) {
    quantities.set(line.sku, (quantities.get(line.sku) ?? 0) + line.quantity);
  }
  return [...quantities.entries()].map(([sku, quantity]) => ({ sku, quantity }));
}

/** `seen` vu par l'auteur, et celui que le bon dirait aujourd'hui : les mêmes deux totaux ? */
export function sameDeliveredSeen(a: DeliveredCorrectionSeen, b: DeliveredCorrectionSeen): boolean {
  return (
    a.billableBeforeCents === b.billableBeforeCents && a.billableAfterCents === b.billableAfterCents
  );
}
