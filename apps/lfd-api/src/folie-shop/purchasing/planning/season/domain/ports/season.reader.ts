import type { SeasonSnapshot, SeasonStatus } from "../entities/season.js";

/** Une saison dans la liste : combien de produits, pas lesquels. */
export interface SeasonSummary extends Omit<SeasonSnapshot, "products"> {
  readonly productCount: number;
}

/** Le port de **lecture** des saisons, distinct du dépôt (ISP) : il ne verrouille rien. */
export abstract class SeasonReader {
  /** Celles d'un statut, la vente la plus tardive d'abord. */
  abstract list(status: SeasonStatus): Promise<readonly SeasonSummary[]>;

  abstract one(id: string): Promise<SeasonSnapshot | null>;

  /**
   * Les `limit` dernières saisons dont la vente est finie avant ce jour,
   * archivées comprises, la plus récente d'abord.
   */
  abstract lastFinished(before: string, limit: number): Promise<readonly SeasonSnapshot[]>;

  /**
   * Les produits que seul un plan de ventes réassort : dans une saison en
   * service, et permanents dans aucune.
   */
  abstract seasonalProductIds(): Promise<ReadonlySet<string>>;
}
