import type {
  FolieShopArticleLabelView,
  FolieShopPurchaseOrderPricingView,
  FolieShopPurchaseOrderView,
} from '@lfd/backoffice-contracts';

import { minorUnitsField, minorUnitsOf } from '../../data/minor-units';

/** Un article de commande à rattacher, et le prix auquel il a été commandé. */
export interface InvoiceableRow {
  readonly orderItemId: string;
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
  readonly ordered: number;
  readonly received: number;
  readonly unitPriceMinor: number | null;
}

/** Le prix est celui de la ligne : tous les articles d'un carton ont le même. */
export function invoiceableRows(
  { lines }: FolieShopPurchaseOrderView,
  pricing: FolieShopPurchaseOrderPricingView,
): readonly InvoiceableRow[] {
  const prices = new Map(pricing.lines.map((line) => [line.lineId, line.unitPriceMinor]));
  return lines.flatMap((line) =>
    line.items.map(({ id, sku, article, pieces, received }) => ({
      orderItemId: id,
      sku,
      article,
      ordered: pieces,
      received,
      unitPriceMinor: prices.get(line.id) ?? null,
    })),
  );
}

/** Ce que la personne recopie de la facture, pour un article. */
export interface LineDraft {
  readonly pieces: number | null;
  readonly price: string;
}

export interface TypedLine {
  readonly orderItemId: string;
  readonly pieces: number;
  readonly unitPriceMinor: number;
}

/** Les lignes saisies, prêtes à partir ; `null` si un prix est illisible. */
export function typedLines(
  rows: readonly InvoiceableRow[],
  typed: ReadonlyMap<string, LineDraft>,
  exponent: number,
): readonly TypedLine[] | null {
  const lines: TypedLine[] = [];
  for (const { orderItemId, unitPriceMinor: ordered } of rows) {
    const { pieces = null, price } = typed.get(orderItemId) ?? {};
    if (pieces === null || pieces <= 0) {
      continue;
    }
    const unitPriceMinor = minorUnitsOf(
      price ?? (ordered === null ? '' : minorUnitsField(ordered, exponent)),
      exponent,
    );
    if (unitPriceMinor === null) {
      return null;
    }
    lines.push({ orderItemId, pieces, unitPriceMinor });
  }
  return lines;
}
