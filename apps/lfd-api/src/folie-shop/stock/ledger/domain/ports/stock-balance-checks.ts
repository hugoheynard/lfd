/** Un écart entre ce que le registre dit et ce qu'un solde porte. */
export interface QuantityDiscrepancy {
  readonly locationId: string;
  /** `null` pour un écart à l'emplacement. */
  readonly binId: string | null;
  readonly itemRef: string;
  readonly lotRef: string;
  /** La somme des `delta` du registre, ou la somme des lignes d'adresse. */
  readonly expected: number;
  /** Ce que la ligne de solde porte ; 0 si elle manque. */
  readonly recorded: number;
}

/** Ce que la vérification des soldes rend : des écarts, jamais une correction. */
export interface StockBalanceReport {
  /** Le physique par adresse contre la somme du registre. */
  readonly levels: readonly QuantityDiscrepancy[];
  /** Le physique par emplacement contre la somme du registre. */
  readonly allocations: readonly QuantityDiscrepancy[];
  /** Le physique par emplacement contre la somme de ses lignes d'adresse. */
  readonly allocationsAgainstLevels: readonly QuantityDiscrepancy[];
}

/**
 * Le port de **lecture** qui recalcule les soldes à partir du registre
 * (`plan-stock.md`, § 5.3) et rend les écarts. Il ne corrige rien : réécrire
 * un solde sans mouvement violerait la règle « rien ne bouge sans trace ».
 */
export abstract class StockBalanceChecks {
  abstract discrepancies(): Promise<StockBalanceReport>;
}
