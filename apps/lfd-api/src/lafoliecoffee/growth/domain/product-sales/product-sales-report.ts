import type {
  ProductFamilySales,
  ProductSalesFigures,
  ProductSalesRow,
  ProductSalesView,
  RevenuePeriodKey,
} from "@lfd/backoffice-contracts";

import type { RevenuePeriods } from "../revenue/revenue-periods.js";

export type SalesPeriodSide = "current" | "previous";

/** Un produit sur une des deux périodes, additionné par la base. */
export interface ProductSalesTally extends ProductSalesFigures {
  readonly period: SalesPeriodSide;
  readonly sku: string;
  /** Le nom de la ligne la plus récente de la période. */
  readonly name: string;
  /** La famille du catalogue servi aujourd'hui ; `null` hors catalogue. */
  readonly familyId: string | null;
  readonly familyName: string | null;
}

/** Le CA marchandises HT d'une période ; une période sans commande est absente. */
export interface GoodsTally {
  readonly period: SalesPeriodSide;
  readonly goodsHtCents: number;
}

/** Les clients d'un produit sur la période, additionnés par la base. */
export interface ProductClientsTally {
  readonly sku: string;
  readonly clients: number;
  readonly returningClients: number;
  readonly topClientHtCents: number;
}

/** Qui achète les produits de la période, et lesquels s'étaient déjà vendus avant elle. */
export interface ProductHabits {
  readonly clients: readonly ProductClientsTally[];
  readonly soldBefore: readonly string[];
}

const NO_HABITS: ProductHabits = { clients: [], soldBefore: [] };
const NO_CLIENTS = { clients: 0, returningClients: 0, topClientHtCents: 0 };

/** Le libellé d'un SKU qui n'est pas au catalogue servi. */
export const OUTSIDE_CATALOGUE_LABEL = "Hors catalogue";

const NO_SALES: ProductSalesFigures = { orders: 0, pieces: 0, weightGrams: 0, revenueHtCents: 0 };

/**
 * **Le classement des ventes par produit**, la période précédente en regard.
 *
 * Un produit vendu seulement sur la période précédente y figure à zéro :
 * c'est un produit qui a cessé de se vendre, la page doit le montrer. Le nom
 * et la famille sont ceux de la période en cours quand elle a vendu.
 */
export function productSalesReportOf(
  period: RevenuePeriodKey,
  periods: RevenuePeriods,
  tallies: readonly ProductSalesTally[],
  goods: readonly GoodsTally[],
  habits: ProductHabits = NO_HABITS,
): ProductSalesView {
  const products = rowsOf(tallies, habits).sort(byRevenue);
  return {
    period,
    current: { ...periods.current, ...totalsOf(products, goods, "current") },
    previous: { ...periods.previous, ...totalsOf(products, goods, "previous") },
    products,
    families: familiesOf(products),
  };
}

function rowsOf(tallies: readonly ProductSalesTally[], habits: ProductHabits): ProductSalesRow[] {
  const clients = new Map(habits.clients.map(({ sku, ...counts }) => [sku, counts]));
  const soldBefore = new Set(habits.soldBefore);
  const current = new Map(
    tallies.filter((tally) => tally.period === "current").map((tally) => [tally.sku, tally]),
  );
  const previous = new Map(
    tallies.filter((tally) => tally.period === "previous").map((tally) => [tally.sku, tally]),
  );
  const skus = new Set([...current.keys(), ...previous.keys()]);
  return [...skus].map((sku) => {
    const now = current.get(sku);
    const before = previous.get(sku);
    const named = now ?? before;
    return {
      sku,
      name: named?.name ?? sku,
      familyId: named?.familyId ?? null,
      familyName: named?.familyName ?? OUTSIDE_CATALOGUE_LABEL,
      ...figuresOf(now),
      previous: figuresOf(before),
      ...(clients.get(sku) ?? NO_CLIENTS),
      firstSale: now !== undefined && !soldBefore.has(sku),
    };
  });
}

function figuresOf(tally: ProductSalesTally | undefined): ProductSalesFigures {
  if (tally === undefined) {
    return NO_SALES;
  }
  const { orders, pieces, weightGrams, revenueHtCents } = tally;
  return { orders, pieces, weightGrams, revenueHtCents };
}

function byRevenue(left: ProductSalesRow, right: ProductSalesRow): number {
  return (
    right.revenueHtCents - left.revenueHtCents ||
    right.previous.revenueHtCents - left.previous.revenueHtCents ||
    left.sku.localeCompare(right.sku)
  );
}

function totalsOf(
  products: readonly ProductSalesRow[],
  goods: readonly GoodsTally[],
  side: SalesPeriodSide,
): { readonly linesHtCents: number; readonly goodsHtCents: number } {
  const linesHtCents = products.reduce(
    (sum, row) => sum + (side === "current" ? row.revenueHtCents : row.previous.revenueHtCents),
    0,
  );
  const goodsHtCents = goods
    .filter((tally) => tally.period === side)
    .reduce((sum, tally) => sum + tally.goodsHtCents, 0);
  return { linesHtCents, goodsHtCents };
}

function familiesOf(products: readonly ProductSalesRow[]): ProductFamilySales[] {
  const families = new Map<string | null, ProductFamilySales>();
  for (const row of products) {
    const known = families.get(row.familyId);
    families.set(row.familyId, {
      familyId: row.familyId,
      name: known?.name ?? row.familyName,
      products: (known?.products ?? 0) + 1,
      revenueHtCents: (known?.revenueHtCents ?? 0) + row.revenueHtCents,
      previousRevenueHtCents: (known?.previousRevenueHtCents ?? 0) + row.previous.revenueHtCents,
    });
  }
  return [...families.values()].sort(
    (left, right) =>
      right.revenueHtCents - left.revenueHtCents ||
      right.previousRevenueHtCents - left.previousRevenueHtCents ||
      left.name.localeCompare(right.name),
  );
}
