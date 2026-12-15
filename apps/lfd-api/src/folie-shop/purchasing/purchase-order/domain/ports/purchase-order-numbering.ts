/**
 * Le compteur des références de commande, par année de Paris
 * (`PO-2026-0001`). Il ne revient jamais en arrière : un brouillon abandonné
 * laisse un trou, qui ne se comble pas.
 */
export abstract class PurchaseOrderNumbering {
  /** Le numéro suivant de l'année, à partir de 1 ; atomique, dans la transaction de l'appelant. */
  abstract next(year: number): Promise<number>;
}
