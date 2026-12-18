import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Ce qui, dans la fiche existante, répond déjà à la saisie. */
export type TakenContact = "email" | "phone";

/**
 * La fiche à créer au comptoir a l'adresse ou le téléphone d'un particulier
 * déjà inscrit.
 *
 * Jamais de rattachement silencieux : une adresse mal entendue au téléphone
 * rattacherait la commande à quelqu'un d'autre. On nomme donc la personne
 * trouvée (son prénom, jamais son adresse) et le geste de sortie ; l'erreur
 * porte l'identifiant de la fiche pour que l'écran propose de la choisir.
 */
export class ParticularContactTakenError extends BusinessError {
  constructor(
    readonly existingId: string,
    readonly existingFirstName: string,
    readonly taken: TakenContact,
  ) {
    super(
      "account.counter_particular.contact_taken",
      `${taken === "email" ? "Cette adresse e-mail" : "Ce téléphone"} est déjà celui d'une fiche particulier (${existingFirstName === "" ? "prénom non renseigné" : existingFirstName}). Choisissez la fiche existante dans la recherche plutôt que d'en créer une seconde.`,
    );
  }
}

/** La recherche des particuliers est trop courte pour être une recherche. */
export class ParticularSearchTooShortError extends DomainError {
  constructor(readonly minLength: number) {
    super(
      "account.counter_particular.search_too_short",
      `Saisissez au moins ${minLength} caractères (téléphone, prénom ou adresse e-mail) pour chercher un particulier.`,
    );
  }
}

/** La fiche visée n'existe pas, ou n'est pas celle d'un particulier. */
export class CounterParticularNotFoundError extends ResourceNotFoundError {
  constructor(readonly userId: string) {
    super(
      "account.counter_particular.not_found",
      `Aucune fiche particulier ne porte l'identifiant ${userId}. Rouvrez la fiche depuis la recherche des particuliers.`,
    );
  }
}

/** La fiche appartient à une société : ce n'est pas un particulier. */
export class CounterParticularIsMemberError extends BusinessError {
  constructor(readonly userId: string) {
    super(
      "account.counter_particular.is_member",
      "Cette personne est rattachée à une société : son adresse e-mail se change depuis la fiche de la société, pas depuis la saisie particulier.",
    );
  }
}

/** La personne se connecte : son adresse est celle de son compte en ligne. */
export class CounterParticularConnectableError extends BusinessError {
  constructor(readonly userId: string) {
    super(
      "account.counter_particular.connectable",
      "Ce particulier a un compte en ligne : son adresse e-mail est celle de sa connexion, et il la change lui-même depuis son espace.",
    );
  }
}

/** Le geste ajoute une adresse ; il n'en remplace pas une. */
export class CounterParticularHasEmailError extends BusinessError {
  constructor(readonly userId: string) {
    super(
      "account.counter_particular.has_email",
      "Cette fiche a déjà une adresse e-mail : ce geste n'en ajoute qu'à une fiche qui n'en a pas. Une adresse posée ne se remplace pas d'ici.",
    );
  }
}

/** L'adresse est déjà celle d'une autre fiche — une adresse, une fiche. */
export class CounterParticularEmailTakenError extends BusinessError {
  constructor(
    readonly existingId: string,
    readonly existingFirstName: string,
  ) {
    super(
      "account.counter_particular.email_taken",
      `Cette adresse e-mail est déjà celle d'une autre fiche client (${existingFirstName === "" ? "prénom non renseigné" : existingFirstName}). Vérifiez l'adresse avec la personne ; si c'est bien elle, choisissez cette fiche dans la recherche.`,
    );
  }
}
