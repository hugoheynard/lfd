import type { TicketingKeyPurpose } from "../ticketing-key.js";
import type { TicketingKeyRing } from "../ticketing-key-ring.js";

/** Les clés d'un usage, chargées et rangées ensemble. */
export abstract class TicketingKeyRingRepository {
  /**
   * L'anneau de cet usage, sous un verrou tenu jusqu'à la fin de la transaction
   * de l'appelant : deux gestes simultanés passent l'un après l'autre.
   */
  abstract loadForUpdate(purpose: TicketingKeyPurpose): Promise<TicketingKeyRing>;

  /** Insère les clés neuves, écrit les retraits. Aucune ligne ne s'efface. */
  abstract save(ring: TicketingKeyRing): Promise<void>;
}
