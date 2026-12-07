import { HANDOVER_BATCH_MAX_ORDERS } from "@lfd/contracts";

import { HandoverBatchInvalidError } from "../errors/adjustment-errors.js";

/**
 * **Le lot de « Enregistrer le retrait »** : les commandes sans doublon, dans
 * l'ordre reçu, au moins une, au plus {@link HANDOVER_BATCH_MAX_ORDERS}.
 * Chaque commande a sa transaction ; la borne tient la durée de la requête.
 *
 * @throws {HandoverBatchInvalidError} vide, ou trop large.
 */
export function handoverBatchOf(orderIds: readonly string[]): readonly string[] {
  const batch = [...new Set(orderIds)];
  if (batch.length === 0) {
    throw new HandoverBatchInvalidError(
      "Aucune commande à enregistrer : cochez au moins une commande.",
    );
  }
  if (batch.length > HANDOVER_BATCH_MAX_ORDERS) {
    throw new HandoverBatchInvalidError(
      `Un enregistrement groupé prend au plus ${String(HANDOVER_BATCH_MAX_ORDERS)} commandes : ` +
        `${String(batch.length)} sont cochées. Enregistrez-les en plusieurs fois.`,
    );
  }
  return batch;
}
