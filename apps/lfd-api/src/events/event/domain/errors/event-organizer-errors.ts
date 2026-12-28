import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

export class EventOrganizerArchivedError extends BusinessError {
  constructor(readonly entityName: string) {
    super(
      "events.organizer.archived",
      `« ${entityName} » est archivé et ne peut plus être choisi comme organisateur : ` +
        "choisissez-en un autre, ou rétablissez-le d'abord dans « Entités du groupe ».",
    );
  }
}
