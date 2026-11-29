import type { DuplicateParty } from "../services/observed-cancellation.js";

/**
 * Les commandes qu'une garde du doublon compare, lues dans la transaction de
 * l'appelant — sous les deux verrous `orders` du geste, sans verrou pour
 * l'aperçu. Les inconnues sont absentes.
 */
export abstract class DuplicatePartyReader {
  abstract partiesOf(orderIds: readonly string[]): Promise<readonly DuplicateParty[]>;
}
