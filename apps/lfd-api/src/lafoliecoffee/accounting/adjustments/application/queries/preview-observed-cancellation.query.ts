import type { ObservedCancellationCause } from "@lfd/contracts";

/** L'aperçu d'une annulation constatée, avant de la proposer (`plan-pointage-avant-facture.md`, § 29). */
export class PreviewObservedCancellationQuery {
  constructor(
    readonly orderId: string,
    readonly cause: ObservedCancellationCause,
    /** La commande gardée d'un doublon ; `null` pour une autre cause. */
    readonly keptOrderId: string | null,
  ) {}
}
