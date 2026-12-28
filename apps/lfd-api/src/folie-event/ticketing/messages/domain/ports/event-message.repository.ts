import type { EventMessage } from "../event-message.js";

export abstract class EventMessageRepository {
  abstract add(message: EventMessage): Promise<void>;

  /**
   * Le plus ancien message dont l'envoi n'est pas fini, verrouillé jusqu'à la fin
   * de la transaction ; un message qu'un autre passage tient déjà est sauté.
   */
  abstract nextToDeliver(): Promise<EventMessage | null>;

  /** Écrit la fin de l'envoi : rien d'autre d'un message ne change. */
  abstract saveFinish(message: EventMessage): Promise<void>;

  /** Un report : les messages encore en cours suivent la séance qui remplace la leur. */
  abstract follow(legalEntityId: string, fromSessionId: string, toSessionId: string): Promise<void>;
}
