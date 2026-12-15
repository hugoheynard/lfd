import type { CostReversal, LandedCost } from "../entities/landed-costs.js";

export type CountedCost = Omit<LandedCost, "withdrawnAt" | "reversal">;

export interface LandedCostsView {
  readonly shipmentId: string;
  readonly reference: string;
  /** Les frais qui comptent, dans l'ordre de saisie. */
  readonly costs: readonly CountedCost[];
  /** Les frais tardifs contre-passés, hors de la somme. */
  readonly reversed: readonly (CountedCost & { readonly reversal: CostReversal })[];
  /** Leur somme, en centimes d'euro. */
  readonly totalCents: number;
}

/** Le port de **lecture des frais** d'un conteneur, sous `folie_shop_stock_value` (`plan-stock.md`, § 2). */
export abstract class LandedCostsReader {
  abstract of(shipmentId: string): Promise<LandedCostsView | null>;
}
