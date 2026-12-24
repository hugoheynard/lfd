import type { ProductSalesRow } from '@lfd/backoffice-contracts';

export const PRODUCT_SEGMENTS = ['pillar', 'niche', 'tried', 'quiet'] as const;
export type ProductSegment = (typeof PRODUCT_SEGMENTS)[number];

export const SEGMENT_LABELS: Readonly<Record<ProductSegment, string>> = {
  pillar: 'Les piliers',
  niche: 'À faire découvrir',
  tried: 'Essayés, peu repris',
  quiet: 'Discrets',
};

export const SEGMENT_HINTS: Readonly<Record<ProductSegment, string>> = {
  pillar: 'Beaucoup de clients, et ils en reprennent.',
  niche: 'Peu de clients, mais ils en reprennent.',
  tried: 'Beaucoup de clients, mais peu en reprennent.',
  quiet: 'Peu de clients, et peu en reprennent.',
};

const PERCENT = 100;
/** En deçà, une moyenne ne sépare rien. */
const MIN_PRODUCTS = 4;

export interface MapPoint {
  readonly row: ProductSalesRow;
  /** La part des clients qui en ont repris sur la période, de 0 à 100. */
  readonly returning: number;
  readonly segment: ProductSegment;
  /** Un seul client fait plus de la moitié des ventes. */
  readonly dependent: boolean;
}

export interface ProductMap {
  readonly points: readonly MapPoint[];
  readonly averageClients: number;
  readonly averageReturning: number;
}

/**
 * **Chaque produit vendu, d'après ses clients et ceux qui y reviennent.** Les
 * limites sont les moyennes de la période : « beaucoup » se dit par rapport aux
 * autres produits, pas dans l'absolu. `null` quand il y en a trop peu.
 */
export function productMapOf(rows: readonly ProductSalesRow[]): ProductMap | null {
  const sold = rows.filter((row) => row.clients > 0);
  if (sold.length < MIN_PRODUCTS) {
    return null;
  }
  const averageClients = average(sold.map((row) => row.clients));
  const averageReturning = average(sold.map(returningShareOf));
  return {
    averageClients,
    averageReturning,
    points: sold.map((row) => {
      const returning = returningShareOf(row);
      return {
        row,
        returning,
        segment: segmentOf(row.clients >= averageClients, returning >= averageReturning),
        dependent: row.topClientHtCents * 2 > row.revenueHtCents,
      };
    }),
  };
}

export function returningShareOf(row: ProductSalesRow): number {
  return row.clients === 0 ? 0 : (row.returningClients / row.clients) * PERCENT;
}

function segmentOf(popular: boolean, returning: boolean): ProductSegment {
  if (popular) {
    return returning ? 'pillar' : 'tried';
  }
  return returning ? 'niche' : 'quiet';
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
