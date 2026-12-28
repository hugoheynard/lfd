import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { GuestAllergies } from "../entities/guest-allergies.js";

/** Le port d'écriture des réponses, dans la transaction du geste. */
export abstract class GuestAllergiesRepository {
  /** `null` : sans réponse. */
  abstract load(subject: SeatingRef, guestRef: string): Promise<GuestAllergies | null>;

  /** Remplace la réponse précédente : il n'en reste pas d'historique. */
  abstract save(answer: GuestAllergies, ticket: WriteTicket): Promise<void>;

  /** Un effacement PHYSIQUE : retirer son accord ne laisse rien. */
  abstract erase(answer: GuestAllergies, ticket: WriteTicket): Promise<void>;
}
