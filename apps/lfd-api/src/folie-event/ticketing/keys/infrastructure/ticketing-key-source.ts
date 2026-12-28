import type { OpenedTicketingKeys } from "./sealed-ticketing-key.js";

/** Lit et ouvre toutes les clés rangées, en une lecture : c'est ce que le trousseau garde en mémoire. */
export abstract class TicketingKeySource {
  abstract readAll(): Promise<OpenedTicketingKeys>;
}
