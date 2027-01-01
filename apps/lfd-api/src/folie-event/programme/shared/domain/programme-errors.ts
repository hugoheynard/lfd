import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Hors de ses sociétés ou inexistante : la même réponse, pour ne rien révéler. */
export class CompanyNotManagedError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.company_not_managed",
      "Cette société n'existe pas, ou vous ne la gérez pas dans Folie Events : choisissez-en une de votre liste, ou demandez à ce qu'on vous l'ouvre.",
    );
  }
}

export class CompanyOutOfServiceError extends BusinessError {
  constructor() {
    super(
      "folie_event.company_out_of_service",
      "Cette société est archivée : on n'y crée plus rien. Choisissez une société en service.",
    );
  }
}

export class StaleVersionError extends BusinessError {
  constructor(label: string) {
    super(
      "folie_event.stale_version",
      `« ${label} » a été modifié entre-temps : rechargez la page pour voir la dernière version, puis refaites votre changement.`,
    );
  }
}

export class NameRequiredError extends DomainError {
  constructor() {
    super("folie_event.name_required", "Donnez un nom : il ne peut pas être vide.");
  }
}

export class NameTooLongError extends DomainError {
  constructor(max: number) {
    super("folie_event.name_too_long", `Ce nom est trop long : ${String(max)} caractères au plus.`);
  }
}

/** Une couleur d'affiche que le site ne saurait pas peindre. */
export class InvalidPosterColorError extends DomainError {
  constructor(color: string) {
    super(
      "folie_event.invalid_poster_color",
      `« ${color} » n'est pas une couleur : écrivez un dièse et six chiffres ou lettres de a à f, comme #ff5a2b.`,
    );
  }
}
