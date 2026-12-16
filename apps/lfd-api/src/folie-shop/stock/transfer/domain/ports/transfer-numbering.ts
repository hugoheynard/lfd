/**
 * Le compteur des numéros de transfert, par année de Paris (`TR-2026-0001`).
 * Il ne revient jamais en arrière : un brouillon abandonné laisse un trou.
 */
export abstract class TransferNumbering {
  /** Le numéro suivant de l'année, à partir de 1 ; atomique, dans la transaction de l'appelant. */
  abstract next(year: number): Promise<number>;
}
