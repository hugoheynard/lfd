import { EURO, goodsInMillicents, RATE_SCALE } from "../../../../../stock/channels/index.js";
import { CurrencyCode } from "../../../../shared/domain/currency-code.js";

/** Des pièces d'un article, à leur prix fournisseur. */
export interface PricedItem {
  readonly sku: string;
  readonly currencyCode: string;
  readonly unitPriceMinor: number;
  readonly pieces: number;
}

/** Ce qu'une catégorie a déjà pris sur le budget, en millicentimes d'euro. */
export interface CategorySpending {
  /** `null` : le catalogue ne connaît plus ces articles. */
  readonly categoryId: string | null;
  readonly engagedMillicents: bigint;
  readonly receivedMillicents: bigint;
  /** Ce qui n'est pas dans l'engagé, faute de taux de plan : en unité mineure, par devise. */
  readonly uncounted: ReadonlyMap<string, bigint>;
}

export type CategoryOf = (sku: string) => string | null;

/**
 * **Ce que des pièces coûteront, par catégorie**, au taux de plan
 * (`plan-stock.md`, § 10.3 bis) : converti ligne par ligne, comme à la
 * réception. Une devise sans taux n'est pas convertie à vue : elle est nommée.
 */
export function engagedByCategory(
  items: readonly PricedItem[],
  categoryOf: CategoryOf,
  rates: ReadonlyMap<string, bigint>,
): readonly CategorySpending[] {
  const spending = new Map<string | null, CategorySpending>();
  for (const item of items.filter(({ pieces }) => pieces > 0)) {
    const categoryId = categoryOf(item.sku);
    const before = spending.get(categoryId) ?? nothingSpent(categoryId);
    const rate = item.currencyCode === EURO ? RATE_SCALE : rates.get(item.currencyCode);
    spending.set(
      categoryId,
      rate === undefined
        ? { ...before, uncounted: plus(before.uncounted, item.currencyCode, minorOf(item)) }
        : { ...before, engagedMillicents: before.engagedMillicents + costOf(item, rate) },
    );
  }
  return [...spending.values()];
}

/** Le reçu, au coût réel (§ 9.1) : il ne dépend d'aucun taux de plan. */
export function receivedByCategory(
  values: readonly { readonly sku: string; readonly millicents: bigint }[],
  categoryOf: CategoryOf,
): readonly CategorySpending[] {
  return values.map(({ sku, millicents }) => ({
    ...nothingSpent(categoryOf(sku)),
    receivedMillicents: millicents,
  }));
}

/** Additionne des dépenses, une entrée par catégorie. */
export function totalled(
  ...parts: readonly (readonly CategorySpending[])[]
): ReadonlyMap<string | null, CategorySpending> {
  const totals = new Map<string | null, CategorySpending>();
  for (const part of parts.flat()) {
    const before = totals.get(part.categoryId) ?? nothingSpent(part.categoryId);
    totals.set(part.categoryId, {
      categoryId: part.categoryId,
      engagedMillicents: before.engagedMillicents + part.engagedMillicents,
      receivedMillicents: before.receivedMillicents + part.receivedMillicents,
      uncounted: [...part.uncounted].reduce(
        (sum, [code, minor]) => plus(sum, code, minor),
        before.uncounted,
      ),
    });
  }
  return totals;
}

export function nothingSpent(categoryId: string | null): CategorySpending {
  return { categoryId, engagedMillicents: 0n, receivedMillicents: 0n, uncounted: new Map() };
}

function costOf(item: PricedItem, perEuroMicros: bigint): bigint {
  const { pieces, unitPriceMinor, currencyCode } = item;
  const currencyExponent = CurrencyCode.of(currencyCode).exponent;
  return goodsInMillicents({ pieces, unitPriceMinor, currencyExponent, perEuroMicros });
}

function minorOf({ pieces, unitPriceMinor }: PricedItem): bigint {
  return BigInt(pieces) * BigInt(unitPriceMinor);
}

function plus(
  amounts: ReadonlyMap<string, bigint>,
  code: string,
  minor: bigint,
): ReadonlyMap<string, bigint> {
  return new Map([...amounts, [code, (amounts.get(code) ?? 0n) + minor]]);
}
