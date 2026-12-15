/** Les pièces de chaque article, toute la société confondue — transit et quarantaine compris. */
export abstract class StockTotalsReader {
  /** Un article sans pièce n'a pas d'entrée. */
  abstract totals(): Promise<ReadonlyMap<string, number>>;
}
