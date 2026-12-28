import type { EventCancellation } from "../event-cancellation.js";

/** Écrire la décision d'annuler une soirée payante : une pièce, ajoutée une fois. */
export abstract class EventCancellationRepository {
  /** Dans la transaction de l'annulation. Une seconde décision pour le même événement est refusée en base. */
  abstract add(cancellation: EventCancellation): Promise<void>;
}
