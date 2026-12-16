/** La plus grande page qu'on sert. */
export const VALUATION_PAGE_MAX = 200;

/** `offset` ≥ 0, `limit` de 1 à `VALUATION_PAGE_MAX`. */
export interface Page {
  readonly offset: number;
  readonly limit: number;
}

/** Une page, et combien il y a de lignes en tout. */
export interface Paged<T> {
  readonly count: number;
  readonly items: readonly T[];
}

export function pageOf<T>(all: readonly T[], { offset, limit }: Page): Paged<T> {
  return { count: all.length, items: all.slice(offset, offset + limit) };
}
