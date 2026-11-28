import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * **Le dossier attend ses BL.** À l'arrêt, le commerce fait naître les BL dans
 * un abonné que rien n'ordonne avant celui du dossier : tant qu'une commande
 * de la journée n'a pas le sien, le dossier ne part pas, et la livraison du
 * fait est rejouée plus tard (décidé par Hugo le 2026-11-25 : « on doit
 * toujours avoir tous les BL »).
 */
export class DossierAwaitsDeliveryNotesError extends TechnicalError {
  constructor(serviceDay: string, missing: number) {
    super(
      "production.dossier.awaits_delivery_notes",
      `Le dossier du ${serviceDay} attend encore ${String(missing)} bon(s) de livraison : il partira quand ils seront nés.`,
    );
  }
}

/**
 * **Le dossier entier est demandé à l'écran avant que ses BL soient nés.**
 * Entre l'arrêt et le passage de l'abonné du commerce, un dossier tiré sortait
 * sans BL, sans rien dire ; il est refusé, comme l'e-mail est retenu, et la
 * personne réessaie une minute plus tard. Un extrait qui ne demande pas les
 * BL reste permis.
 */
export class DossierDeliveryNotesPendingError extends BusinessError {
  constructor(missing: number) {
    super(
      "production.dossier.delivery_notes_pending",
      `Les bons de livraison sont en cours de création (${String(missing)} manquant${missing > 1 ? "s" : ""}) : réessayez dans une minute.`,
    );
  }
}
