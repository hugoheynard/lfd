import type { EventContactFields } from "../../domain/value-objects/event-contact.js";

/** **Noter un client sans compte**, à la place du client enregistré. */
export class SetEventContactCommand {
  constructor(
    readonly eventId: string,
    readonly contact: EventContactFields,
    readonly staffUserId: string,
  ) {}
}
