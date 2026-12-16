import type { ScanPhase } from "../entities/transfer-state.js";

/**
 * Les lectures déjà reçues d'un comptage (`plan-stock.md`, § 6). À lire sous
 * le verrou du transfert ; la clé unique `(transfert, comptage, lecture)` de
 * la base tient la même règle en dernier.
 */
export abstract class TransferScanLog {
  /** Celles de `scanIds` qui sont déjà écrites. */
  abstract known(
    transferId: string,
    phase: ScanPhase,
    scanIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
}
