/** Les pièces du stock qui ont leur propre suite de numéros, par année de Paris. */
export type StockDocumentSeries = "count" | "write_off";

/**
 * Le compteur des inventaires et des pertes. Il ne revient jamais en arrière :
 * un inventaire abandonné garde son numéro.
 */
export abstract class StockDocumentNumbering {
  /** Le numéro suivant, à partir de 1 ; atomique, dans la transaction de l'appelant. */
  abstract next(series: StockDocumentSeries, year: number): Promise<number>;
}
