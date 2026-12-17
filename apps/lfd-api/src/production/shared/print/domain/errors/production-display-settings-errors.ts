import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

/** Toutes les parties retirées : il ne resterait aucun papier à tirer. */
export class DossierWithoutPartError extends BusinessError {
  constructor() {
    super(
      "production.display_settings.dossier_without_part",
      "Le dossier doit garder au moins une partie : réactivez-en une avant de retirer celle-ci.",
    );
  }
}
