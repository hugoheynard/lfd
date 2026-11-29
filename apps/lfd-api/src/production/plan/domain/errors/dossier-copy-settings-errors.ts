import { DomainError } from "../../../../platform/shared/errors/app-error.js";
import { MAX_DOSSIER_COPIES } from "../services/day-dossier-selection.js";

/** Un nombre d'exemplaires réglé hors de 1 à 5, ou qui n'est pas un entier. */
export class InvalidDossierCopiesError extends DomainError {
  constructor(parts: readonly string[]) {
    super(
      "production.dossier_copies.invalid",
      `Le nombre d'exemplaires doit être un entier de 1 à ${String(MAX_DOSSIER_COPIES)} (${parts.join(", ")}).`,
    );
  }
}
