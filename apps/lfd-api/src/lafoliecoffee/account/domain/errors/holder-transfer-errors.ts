import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du geste « Changer l'adresse du détenteur ». Chaque message nomme
 * le cas réel et le geste de sortie : il est lu par un commercial qui n'a pas
 * le code sous les yeux.
 */

/**
 * La fiche porte un détenteur, mais aucun compte ne détient la société.
 *
 * Transférer suppose un rattachement `owner` à rétrograder. Sans lui, il n'y a
 * rien à transférer : l'accès détenteur s'ouvre par le rattachement.
 */
export class CompanyHasNoHolderAccountError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.no_holder_account",
      "Aucun compte ne détient encore cette société : il n'y a pas de détention à transférer. " +
        "Ouvrir l'accès détenteur à la bonne adresse depuis la fiche, puis recommencer si besoin.",
    );
  }
}

/**
 * Le détenteur a changé pendant le geste : un autre transfert, ou un autre
 * rattachement, est passé entre la lecture et l'écriture.
 *
 * Rien n'est écrit (la transaction est annulée) ; la nouvelle adresse reste
 * gestionnaire, et le geste se rejoue après avoir relu la fiche.
 */
export class HolderTransferRaceLostError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.holder_transfer_race_lost",
      "Le détenteur de cette société a changé pendant l'opération : rien n'a été transféré. " +
        "Recharger la fiche pour voir le détenteur actuel, puis refaire « Changer l'adresse du détenteur » si besoin.",
    );
  }
}

/**
 * « Modifier » le détenteur, depuis le back-office, avec une autre adresse que
 * celle de son compte : corriger le texte ne déplacerait pas la clé de
 * l'espace, et la fiche mentirait sur qui se connecte.
 */
export class HolderEmailChangeRequiresTransferError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.holder_email_change_requires_transfer",
      "L'adresse du détenteur est son adresse de connexion : la modifier ici ne déplace pas son accès. " +
        "Pour confier l'espace à une autre adresse, utiliser « Changer l'adresse du détenteur » sur la carte du détenteur.",
    );
  }
}

/**
 * Le même refus, depuis l'espace client : seul le détenteur change sa propre
 * adresse de connexion, depuis son profil.
 */
export class HolderEmailChangedByMemberError extends BusinessError {
  constructor(readonly companyId: string) {
    super(
      "account.company.holder_email_changed_by_member",
      "L'adresse du détenteur est son adresse de connexion : elle ne se modifie pas ici. " +
        "Le détenteur la change lui-même dans « Mes informations ».",
    );
  }
}
