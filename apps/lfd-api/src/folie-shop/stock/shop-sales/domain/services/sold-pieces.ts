import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";

/** Des pièces vendues d'un article : ce que le stock en a sorti, et ce qu'il croyait absent. */
export interface SoldPieces {
  readonly sku: string;
  readonly quantity: number;
  /** Sorties du stock : au plus le physique. */
  readonly posted: number;
  /** `posted + missing = quantity`. */
  readonly missing: number;
}

/** Une ligne vendue. `components` : ce qu'un kit virtuel fait sortir ; vide pour un article ordinaire. */
export interface SoldLine extends SoldPieces {
  readonly components: readonly SoldPieces[];
}

/**
 * Confronte des lignes au physique (`plan-stock.md`, § 7.5, § 8). Un article se
 * partage entre les lignes qui en demandent : les ventes à l'unité d'abord, puis
 * les kits dans l'ordre du lot. D'un kit, on sort ce qu'il y a de chaque
 * composant, et il compte pour sorti quand tous ses composants y sont.
 */
export function measured(
  lines: readonly SoldLine[],
  onHandOf: (sku: string) => number,
): readonly SoldLine[] {
  const left = new Map<string, number>();
  const take = (sku: string, quantity: number): SoldPieces => {
    const held = left.get(sku) ?? Math.max(onHandOf(sku), 0);
    const posted = Math.min(quantity, held);
    left.set(sku, held - posted);
    return { sku, quantity, posted, missing: quantity - posted };
  };
  const single = new Map(
    lines
      .filter(({ components }) => components.length === 0)
      .map(({ sku, quantity }) => [sku, take(sku, quantity)]),
  );
  return lines.map((line) => {
    const components = line.components.map(({ sku, quantity }) => take(sku, quantity));
    const { posted, missing } = single.get(line.sku) ?? wholeKits(line, components);
    return { sku: line.sku, quantity: line.quantity, posted, missing, components };
  });
}

function wholeKits(
  { quantity }: SoldLine,
  components: readonly SoldPieces[],
): Pick<SoldPieces, "posted" | "missing"> {
  const posted = Math.min(
    ...components.map((one) => Math.floor(one.posted / (one.quantity / quantity))),
  );
  return { posted, missing: quantity - posted };
}

/** Ce que le lot demande au stock, article par article, dans l'ordre des SKU : un kit n'y est pas. */
export function stockPieces(lines: readonly SoldLine[]): readonly SoldPieces[] {
  const totals = new Map<string, SoldPieces>();
  for (const { components, ...line } of lines) {
    for (const { sku, quantity, posted, missing } of components.length === 0
      ? [line]
      : components) {
      const before = totals.get(sku) ?? { sku, quantity: 0, posted: 0, missing: 0 };
      totals.set(sku, {
        sku,
        quantity: before.quantity + quantity,
        posted: before.posted + posted,
        missing: before.missing + missing,
      });
    }
  }
  return [...totals.values()].sort((a, b) => compareCodes(a.sku, b.sku));
}
