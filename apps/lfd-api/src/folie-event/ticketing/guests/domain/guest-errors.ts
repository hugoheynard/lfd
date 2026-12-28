import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/** L'événement n'existe pas, ou il est d'une société que la personne ne gère pas : la même réponse (`plan-e1.md`, § 6). */
export class GuestsEventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.guests.not_found",
      "Cet événement n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des événements.",
    );
  }
}
