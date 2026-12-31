import type { BillableLine } from "../ports/billable-articles.js";

const THOUSANDTHS_PER_PIECE = 1_000;

/** Les quantités cumulées par article, dans l'ordre de sa première ligne. */
export function quantitiesByReference(lines: readonly BillableLine[]): ReadonlyMap<string, number> {
  const quantities = new Map<string, number>();
  for (const { reference, quantityThousandths } of lines) {
    quantities.set(reference, (quantities.get(reference) ?? 0) + quantityThousandths);
  }
  return quantities;
}

/**
 * La quantité que le tarificateur lit : des grammes au poids — un millième de
 * kilo en est un —, des pièces entières sinon. `null` : une fraction de pièce.
 */
export function pricingQuantityOf(
  quantityThousandths: number,
  saleUnit: "piece" | "weight",
): number | null {
  if (saleUnit === "weight") {
    return quantityThousandths;
  }
  return quantityThousandths % THOUSANDTHS_PER_PIECE === 0
    ? quantityThousandths / THOUSANDTHS_PER_PIECE
    : null;
}
