import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Le nom de l'application tierce manque, ou dépasse la place que la commande lui garde. */
export class InvalidThirdPartyAppNameError extends DomainError {
  constructor(reason: string) {
    super(
      "orders.third_party.app_name",
      `Le nom de l'application tierce n'est pas valable (${reason}). Choisissez l'application dans la liste, ou écrivez son nom, de 1 à 60 caractères.`,
    );
  }
}

/** La référence donnée par l'application tierce est trop longue. */
export class InvalidThirdPartyOrderReferenceError extends DomainError {
  constructor(reason: string) {
    super(
      "orders.third_party.order_reference",
      `La référence de l'application tierce n'est pas valable (${reason}). Recopiez le numéro de commande que l'application affiche, 80 caractères au plus.`,
    );
  }
}

/** La commande n'est pas réglée par une application tierce : il n'y a pas de référence à noter. */
export class ThirdPartyReferenceNotApplicableError extends BusinessError {
  constructor(reference: string) {
    super(
      "orders.third_party.reference_not_applicable",
      `La commande ${reference} n'est pas réglée par une application tierce : elle n'a pas de référence d'application à noter.`,
    );
  }
}

/** La référence est déjà notée : elle ne se réécrit pas. */
export class ThirdPartyReferenceAlreadyRecordedError extends BusinessError {
  constructor(reference: string, recorded: string) {
    super(
      "orders.third_party.reference_already_recorded",
      `La référence de l'application est déjà notée sur la commande ${reference} (« ${recorded} ») : une référence posée ne se remplace pas. Si elle est fausse, notez la bonne dans la note de la commande.`,
    );
  }
}

/** L'application choisie n'est plus proposée : archivée entre l'ouverture de la saisie et sa validation, ou inconnue. */
export class ThirdPartyAppNotProposedError extends BusinessError {
  constructor(appId: string) {
    super(
      "orders.third_party.app_not_proposed",
      `L'application tierce choisie (${appId}) n'est plus proposée : elle a été archivée ou n'existe pas. Rechargez la saisie et choisissez une application de la liste, ou « Autre ».`,
    );
  }
}

/** Le nom écrit en « Autre » est celui d'une application de la liste : il faut la choisir. */
export class ThirdPartyAppListedError extends BusinessError {
  constructor(listedName: string) {
    super(
      "orders.third_party.app_listed",
      `« ${listedName} » est dans la liste des applications tierces : choisissez-la plutôt que « Autre ».`,
    );
  }
}
