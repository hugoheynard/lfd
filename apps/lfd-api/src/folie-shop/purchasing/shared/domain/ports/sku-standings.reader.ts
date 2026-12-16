import type { SkuStanding } from "../orderable-skus.js";

/**
 * Ce qui se commande, lu au geste qui écrit un carton ou une ligne
 * (`plan-stock.md`, § 4.3, § 7.5). L'agrégat refuse, ce port ne fait que dire.
 */
export abstract class SkuStandingsReader {
  /** Par SKU ; un SKU que le catalogue ignore n'a pas d'entrée. */
  abstract sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, SkuStanding>>;
}
