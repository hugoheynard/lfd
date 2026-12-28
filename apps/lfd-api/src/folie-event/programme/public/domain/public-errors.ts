import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Inconnue, en brouillon, archivée ou pas encore ouverte : la même réponse,
 * pour ne rien dire de ce que l'équipe prépare.
 */
export class PublicEventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.public.event_not_found",
      "Cette soirée n'existe pas, ou n'est pas encore en ligne : vérifiez l'adresse de la page.",
    );
  }
}
