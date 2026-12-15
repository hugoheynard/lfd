import type { StockDiscrepancy } from "../entities/stock-discrepancy.js";

/** Le port d'**écriture** des écarts de vente. */
export abstract class StockDiscrepancyRepository {
  /**
   * Les écarts ouverts d'un emplacement, par SKU. À lire sous le verrou de la
   * valeur de ces articles, qui range l'un derrière l'autre une vente et un
   * inventaire.
   *
   * @param skus absent : tous.
   */
  abstract openAt(
    locationId: string,
    skus?: readonly string[],
  ): Promise<readonly StockDiscrepancy[]>;

  abstract save(discrepancy: StockDiscrepancy): Promise<void>;
}
