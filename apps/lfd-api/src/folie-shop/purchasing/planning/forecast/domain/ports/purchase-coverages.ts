import type { PurchaseCoverage } from "../entities/purchase-coverage.js";

/** Le port d'**écriture** des couvertures voulues. */
export abstract class PurchaseCoverageRepository {
  /** Retirée comprise ; `null` : jamais réglée. */
  abstract load(categoryId: string): Promise<PurchaseCoverage | null>;

  abstract save(coverage: PurchaseCoverage): Promise<void>;
}

/** Le port de **lecture** des couvertures en vigueur. */
export abstract class PurchaseCoverageReader {
  /** En semaines, par catégorie ; une catégorie non réglée n'a pas d'entrée. */
  abstract all(): Promise<ReadonlyMap<string, number>>;
}
