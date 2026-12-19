import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/** Le bilan d'un événement inconnu, ou d'une société que la personne ne gère pas : la même réponse. */
export class ReportEventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.report.event_not_found",
      "Cet événement n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des événements.",
    );
  }
}
