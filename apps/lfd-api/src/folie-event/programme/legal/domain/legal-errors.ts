import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

export class SiteTextsReservedError extends BusinessError {
  constructor() {
    super(
      "folie_event.legal.site_reserved",
      "Ce texte s'applique à toutes les sociétés du site : seule une personne qui les gère toutes peut l'écrire. Demandez à ce qu'on vous les ouvre, ou confiez-lui ce texte.",
    );
  }
}

export class LegalVersionNotFoundError extends ResourceNotFoundError {
  constructor() {
    super("folie_event.legal.not_found", "Ce texte n'existe pas, ou il n'est pas encore publié.");
  }
}
