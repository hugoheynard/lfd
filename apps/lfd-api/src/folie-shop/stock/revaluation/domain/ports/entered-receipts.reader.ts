import type { EnteredReceipt } from "../entered-receipt.js";

/**
 * Les réceptions **validées**, pour un coût connu après elles. Sans verrou :
 * une réception validée ne change plus.
 */
export abstract class EnteredReceiptsReader {
  /** `null` : ce conteneur n'a pas de réception validée. */
  abstract ofShipment(shipmentId: string): Promise<EnteredReceipt | null>;

  /** Dans l'ordre des validations ; une réception inconnue ou en comptage n'a pas d'entrée. */
  abstract byIds(ids: readonly string[]): Promise<ReadonlyMap<string, EnteredReceipt>>;
}
