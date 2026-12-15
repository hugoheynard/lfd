import type { Transfer } from "../entities/transfer.js";

/** Le port d'**écriture** du transfert : il rend l'agrégat, et le reprend en entier. */
export abstract class TransferRepository {
  /**
   * Verrouille le transfert jusqu'à la fin de l'unité de travail : deux
   * gestes simultanés passent l'un après l'autre, et le second lit l'état que
   * le premier a laissé.
   */
  abstract load(id: string): Promise<Transfer | null>;

  abstract save(transfer: Transfer): Promise<void>;
}
