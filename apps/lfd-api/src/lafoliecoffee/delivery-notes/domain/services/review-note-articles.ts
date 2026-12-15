import type { SaleUnit } from "@lfd/money";

import type { DeliveryNoteLineState } from "../value-objects/delivery-note-line.js";

/**
 * Un article du bon remis, toutes ses lignes sommées : un geste commercial
 * découpe la sienne en plusieurs, et l'écran comme la revue parlent
 * d'articles.
 */
export interface ReviewNoteArticle {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  /** Le prix de la commande, jamais celui d'un geste. */
  readonly unitPriceMillicents: number;
  /** Tout ce qui est parti, articles à geste compris. */
  readonly quantity: number;
  /** Ce qui est parti sous un geste que le bon porte : il garde son prix figé. */
  readonly gesturedQuantity: number;
  /** Ce que facturent ses articles sous un geste. */
  readonly gesturedCents: number;
  /** Ce que facturent ses articles au prix de la commande, gestes exclus. */
  readonly atOrderPriceCents: number;
}

/** Les articles du bon, dans l'ordre de leur première ligne. */
export function reviewNoteArticlesOf(
  lines: readonly DeliveryNoteLineState[],
): readonly ReviewNoteArticle[] {
  const articles = new Map<string, ReviewNoteArticle>();
  for (const line of lines) {
    const { gesture } = line;
    const known = articles.get(line.sku);
    articles.set(line.sku, {
      sku: line.sku,
      productName: line.productName,
      saleUnit: line.saleUnit,
      unitPriceMillicents:
        known?.unitPriceMillicents ?? gesture?.chainUnitMillicents ?? line.unitPriceMillicents,
      quantity: (known?.quantity ?? 0) + line.quantity,
      gesturedQuantity:
        (known?.gesturedQuantity ?? 0) + (gesture === undefined ? 0 : line.quantity),
      gesturedCents:
        (known?.gesturedCents ?? 0) + (gesture === undefined ? 0 : line.lineTotalCents),
      atOrderPriceCents:
        (known?.atOrderPriceCents ?? 0) + (gesture === undefined ? line.lineTotalCents : 0),
    });
  }
  return [...articles.values()];
}
