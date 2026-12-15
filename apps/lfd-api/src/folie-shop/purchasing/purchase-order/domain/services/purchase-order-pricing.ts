import { linePieces, type PurchaseOrderLine } from "../entities/purchase-order-line.js";
import type { PricedLineView } from "../ports/purchase-order-pricing.reader.js";

/** Les lignes chiffrées et le total d'une commande. */
export interface PurchaseOrderPricing {
  readonly lines: readonly PricedLineView[];
  /** `null` tant qu'une ligne n'a pas de prix. */
  readonly totalMinor: number | null;
}

/**
 * Chiffre une commande dans sa devise, en unité mineure : pièces × prix
 * unitaire par ligne, puis la somme. Des entiers de bout en bout ; les bornes
 * d'une ligne (`LINE_PIECES_MAX`, `UNIT_PRICE_MAX`, 200 lignes) gardent le
 * total sous `Number.MAX_SAFE_INTEGER`. La conversion en euros n'est pas ici :
 * elle se fait par ligne à la réception (`plan-stock.md`, § 4.6).
 */
export function priceOrder(lines: readonly PurchaseOrderLine[]): PurchaseOrderPricing {
  const priced = [...lines]
    .sort((a, b) => a.position - b.position)
    .map((line) => {
      const pieces = linePieces(line);
      return {
        lineId: line.id,
        position: line.position,
        pieces,
        unitPriceMinor: line.unitPriceMinor,
        totalMinor: line.unitPriceMinor === null ? null : pieces * line.unitPriceMinor,
      };
    });
  const complete = priced.every((line) => line.totalMinor !== null);
  return {
    lines: priced,
    totalMinor: complete ? priced.reduce((sum, line) => sum + (line.totalMinor ?? 0), 0) : null,
  };
}
