import type { MadeTicketingKey, TicketingKeyPurpose } from "../ticketing-key.js";

/** **Fabrique une clé neuve**, déjà scellée : le domaine n'en voit jamais le secret. */
export abstract class TicketingKeyMaker {
  abstract make(purpose: TicketingKeyPurpose): MadeTicketingKey;
}
