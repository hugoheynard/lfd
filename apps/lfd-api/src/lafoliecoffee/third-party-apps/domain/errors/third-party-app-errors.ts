import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Le nom d'une application tierce manque, ou dépasse la place que la liste lui garde. */
export class InvalidThirdPartyAppListNameError extends DomainError {
  constructor(reason: string) {
    super(
      "third_party_apps.name",
      `Le nom de l'application tierce n'est pas valable (${reason}). Écrivez son nom tel que l'équipe le reconnaît, de 1 à 60 caractères.`,
    );
  }
}

/**
 * Le nom est déjà celui d'une application de la liste, sans casse ni espaces
 * — archivées comprises : un nom archivé se désarchive, il ne se recrée pas.
 */
export class ThirdPartyAppNameTakenError extends BusinessError {
  constructor(name: string, archived: boolean) {
    super(
      "third_party_apps.name_taken",
      archived
        ? `« ${name} » est déjà dans la liste des applications tierces, archivée : désarchivez-la plutôt que d'en créer une autre.`
        : `« ${name} » est déjà dans la liste des applications tierces : deux applications ne portent pas le même nom, sans compter majuscules ni espaces.`,
    );
  }
}

/** Aucune application tierce sous cet identifiant. */
export class ThirdPartyAppNotFoundError extends ResourceNotFoundError {
  constructor(appId: string) {
    super(
      "third_party_apps.not_found",
      `Aucune application tierce ne porte l'identifiant ${appId}. Rechargez la liste des applications tierces.`,
    );
  }
}

/** L'application est archivée : elle ne se renomme pas, et ne s'archive pas deux fois. */
export class ThirdPartyAppArchivedError extends BusinessError {
  constructor(name: string) {
    super(
      "third_party_apps.archived",
      `L'application « ${name} » est archivée : désarchivez-la d'abord pour la modifier.`,
    );
  }
}

/** L'application n'est pas archivée : il n'y a rien à désarchiver. */
export class ThirdPartyAppNotArchivedError extends BusinessError {
  constructor(name: string) {
    super(
      "third_party_apps.not_archived",
      `L'application « ${name} » est déjà proposée à la saisie : il n'y a rien à désarchiver.`,
    );
  }
}
