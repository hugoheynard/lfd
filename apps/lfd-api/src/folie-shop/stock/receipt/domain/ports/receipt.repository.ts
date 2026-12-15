import type { Receipt } from "../entities/receipt.js";

/** Le port d'**écriture** de la réception : il rend l'agrégat, et le reprend en entier. */
export abstract class ReceiptRepository {
  /**
   * Verrouille la réception jusqu'à la fin de l'unité de travail : deux
   * postes qui comptent ensemble, ou deux validations, passent l'un après
   * l'autre.
   */
  abstract load(id: string): Promise<Receipt | null>;

  /** @throws {ReceiptAlreadyOpenError} la base refuse une seconde réception du conteneur. */
  abstract save(receipt: Receipt): Promise<void>;
}
