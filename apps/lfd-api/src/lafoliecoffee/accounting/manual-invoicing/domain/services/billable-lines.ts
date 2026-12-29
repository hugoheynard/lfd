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

/** Chaque mot cherché est dans le nom ou la référence, sans égard à la casse ni aux accents. */
export function matchesArticleSearch(
  article: { readonly name: string; readonly sku: string },
  text: string,
): boolean {
  const haystack = folded(`${article.sku} ${article.name}`);
  return folded(text)
    .split(/\s+/u)
    .every((word) => haystack.includes(word));
}

function folded(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}
