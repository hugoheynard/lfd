import type { CancellationRefundFailure } from "../cancellation-refund-failure.js";

/**
 * **Les échecs de l'exécuteur, en écriture** : chargés sous verrou, puis
 * enregistrés. L'échec s'écrit dans SA transaction : celle de la commande
 * vient d'être défaite.
 */
export abstract class CancellationRefundFailureRepository {
  /** Verrouillé ; `null` : la commande n'a jamais échoué pour cette annulation. */
  abstract load(
    eventCancellationId: string,
    purchaseId: string,
    legalEntityIds: readonly string[],
  ): Promise<CancellationRefundFailure | null>;

  abstract save(failure: CancellationRefundFailure): Promise<void>;
}
