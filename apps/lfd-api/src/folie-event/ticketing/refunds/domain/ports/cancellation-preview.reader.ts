import type { CancellationTally } from "../event-cancellation.js";

/** Ce qu'annuler la soirée rendrait, compté sur les billets de la soirée. */
export interface CancellationPreview extends CancellationTally {
  /** Les billets payés que l'annulation rendrait. */
  readonly tickets: number;
  /** Les billets payés déjà entrés : ils restent, et ne se rendent pas (question 4). */
  readonly usedTickets: number;
  /** Les billets gratuits et offerts encore valides : annulés sans argent. */
  readonly freeTickets: number;
  /** Les commandes payées sans place : elles restent dans « À rembourser ». */
  readonly unfulfilledPurchases: number;
}

/**
 * **L'aperçu d'une annulation** (`plan-e5.md`, § 6.4), lu par l'écran avant de
 * valider et relu par la validation sous le verrou exclusif de l'événement :
 * le même compte des deux côtés, sans quoi l'aperçu mentirait.
 */
export abstract class CancellationPreviewReader {
  abstract ofEvent(eventId: string, legalEntityId: string): Promise<CancellationPreview>;
}
