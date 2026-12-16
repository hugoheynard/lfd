import type { TransferPick } from "../entities/transfer-state.js";

/**
 * Ce que les **autres** transferts préparés ont déjà pris à un emplacement :
 * ces pièces ne sont plus sur l'étagère, même si le solde les y compte
 * jusqu'à l'expédition. La liste de préparation ne les propose pas.
 */
export abstract class PendingPicksReader {
  abstract pendingAt(
    locationId: string,
    exceptTransferId: string,
  ): Promise<readonly TransferPick[]>;
}
