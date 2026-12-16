import type { StockCount } from "../entities/stock-count.js";

/** Le port d'**écriture** de l'inventaire : il rend l'agrégat, et le reprend en entier. */
export abstract class StockCountRepository {
  /**
   * Verrouille l'inventaire jusqu'à la fin de l'unité de travail : deux gestes
   * simultanés passent l'un après l'autre, et le second lit l'état que le
   * premier a laissé.
   */
  abstract load(id: string): Promise<StockCount | null>;

  abstract save(count: StockCount): Promise<void>;
}
