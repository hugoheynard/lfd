/** Le rang d'un bon dans son année, à prendre dans la transaction qui l'émet. */
export abstract class PurchaseOrderNumbering {
  /** @throws {PurchaseOrderCounterSilentError} le compteur n'a rien rendu. */
  abstract nextRank(year: number): Promise<number>;
}
