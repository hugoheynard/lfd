import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les clés de la billetterie ne sont pas posées : rien n'est écrit, et la route
 * publique répond 503 en le disant (`plan-e2.md`, § 10). L'équipe technique
 * pose `FOLIE_EVENT_ACCESS_KEY` et `FOLIE_EVENT_TICKET_KEYS`, puis redéploie.
 */
export class TicketingKeysMissingError extends TechnicalError {
  constructor() {
    super(
      "folie_event.ticketing.keys_missing",
      "Les inscriptions sont momentanément fermées : la billetterie n'est pas encore configurée. Réessayez plus tard ; l'équipe technique est prévenue par le bulletin de démarrage.",
    );
  }
}
