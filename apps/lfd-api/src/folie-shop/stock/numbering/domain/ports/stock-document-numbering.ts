/**
 * Les pièces qui ont leur propre suite de numéros, par année de Paris. Le
 * retour au fournisseur est aux achats, qui tirent son numéro par
 * `SupplierReturnReferences`.
 */
export type StockDocumentSeries =
  "count" | "write_off" | "supplier_return" | "kit_order" | "customer_return";

/**
 * Le compteur de ces pièces. Il ne revient jamais en arrière :
 * un inventaire abandonné garde son numéro.
 */
export abstract class StockDocumentNumbering {
  /** Le numéro suivant, à partir de 1 ; atomique, dans la transaction de l'appelant. */
  abstract next(series: StockDocumentSeries, year: number): Promise<number>;
}
