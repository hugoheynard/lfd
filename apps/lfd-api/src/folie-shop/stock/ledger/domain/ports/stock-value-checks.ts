/** Un écart entre le registre et la valeur d'un article, en quantité ou en valeur. */
export interface ValueDiscrepancy {
  readonly itemRef: string;
  readonly expectedQuantity: number;
  readonly recordedQuantity: number;
  readonly expectedValueMillicents: bigint;
  readonly recordedValueMillicents: bigint;
}

/**
 * Le port de **lecture** qui confronte `StockValue` à la somme du registre
 * (`plan-stock.md`, § 9.2) : la valeur totale doit être exactement la somme
 * des valeurs des mouvements. Il rend les écarts, sans rien corriger.
 */
export abstract class StockValueChecks {
  abstract discrepancies(): Promise<readonly ValueDiscrepancy[]>;
}
