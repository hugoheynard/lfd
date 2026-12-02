import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du compte créancier : ICS, IBAN, BIC, gel du titulaire, et la
 * confirmation aux quatre yeux. 🔴 Aucun message ne porte un IBAN.
 */

export class InvalidIbanError extends DomainError {
  constructor(readonly reason: string) {
    super("accounting.iban.invalid", `IBAN invalide — ${reason}`);
  }
}

export class InvalidBicError extends DomainError {
  constructor(
    readonly raw: string,
    readonly reason: string,
  ) {
    super("accounting.bic.invalid", `BIC « ${raw} » : ${reason}`);
  }
}

export class InvalidCreditorIdentifierError extends DomainError {
  constructor(
    readonly raw: string,
    readonly reason: string,
  ) {
    super("accounting.ics.invalid", `Identifiant créancier « ${raw} » : ${reason}`);
  }
}

/**
 * L'identifiant créancier ne se remplace pas.
 *
 * Chaque mandat signé porte l'ICS **imprimé sur le papier**. Le changer ici
 * n'irait pas rechercher les signatures : on se retrouverait à prélever sous un
 * identifiant que le débiteur n'a jamais autorisé, et chaque opération serait
 * contestable. Un ICS qui change est une nouvelle entité émettrice, avec de
 * nouveaux mandats à faire signer.
 */
export class CreditorIdentifierIsImmutableError extends BusinessError {
  constructor(
    readonly current: string,
    readonly attempted: string,
  ) {
    super(
      "accounting.ics.immutable",
      `Cette entité encaisse déjà sous l'ICS ${current} ; il ne peut pas devenir ${attempted}. ` +
        `Les mandats déjà signés portent l'ancien identifiant. Pour encaisser sous un autre ICS, ` +
        `créez une seconde entité juridique et faites resigner les mandats concernés.`,
    );
  }
}

/**
 * Le créancier imprimé sur les mandats déjà signés ne se réécrit pas.
 *
 * Le raisonnement est celui de l'ICS, appliqué à ce que le PAPIER porte : un
 * mandat SEPA nomme le créancier — titulaire et adresse — et le débiteur a
 * autorisé CE nom-là. Le changer ici n'irait pas rechercher les signatures : on
 * prélèverait au nom de quelqu'un que personne n'a autorisé.
 *
 * ⚠️ L'IBAN et le BIC ne sont PAS concernés, et c'est volontaire : aucun mandat
 * ne les porte. Changer de banque reste libre, pour toujours.
 */
export class CreditorIdentityIsFrozenError extends BusinessError {
  constructor(
    readonly current: string,
    readonly attempted: string,
  ) {
    super(
      "accounting.creditor_identity.frozen",
      `Des mandats ont déjà été émis au nom de « ${current} » : ce nom ne peut pas devenir ` +
        `« ${attempted} ». Les papiers signés portent l'ancien. Vous pouvez toujours changer ` +
        `d'IBAN ou de BIC — aucun mandat ne les porte. Pour encaisser sous une autre identité, ` +
        `déclarez une seconde entité juridique et faites resigner les mandats concernés.`,
    );
  }
}

/**
 * La saisie désignée n'est plus en attente : remplacée par une autre,
 * confirmée ou annulée entre l'ouverture de la fiche et le geste.
 */
export class PendingCreditorAccountGoneError extends BusinessError {
  constructor(readonly pendingId: string) {
    super(
      "accounting.creditor_account.pending_gone",
      "Cette modification du compte bancaire n'est plus en attente : elle a été remplacée " +
        "par une autre saisie, confirmée ou annulée entre-temps. Rechargez la fiche de " +
        "l'entité pour voir la saisie en cours.",
    );
  }
}

/**
 * Le confirmateur est l'auteur de la saisie. Mesuré sur la **fiche** du staff
 * (identifiant interne), pas sur l'identifiant de connexion.
 */
export class CreditorAccountSelfConfirmationError extends BusinessError {
  constructor() {
    super(
      "accounting.creditor_account.self_confirmation",
      "Vous avez saisi cette modification du compte bancaire : elle doit être confirmée par " +
        "un autre membre de la comptabilité. Demandez-lui de ressaisir l'IBAN depuis le RIB " +
        "de la banque.",
    );
  }
}

/**
 * L'IBAN ressaisi n'est pas celui de la saisie en attente. Le message ne dit
 * pas où les deux diffèrent : la confirmation à l'aveugle n'a de valeur que
 * si le second membre recopie le RIB, pas la première saisie.
 */
export class CreditorAccountIbanMismatchError extends BusinessError {
  constructor() {
    super(
      "accounting.creditor_account.iban_mismatch",
      "L'IBAN ressaisi ne correspond pas à celui de la modification en attente. Ressaisissez-le " +
        "depuis le RIB remis par la banque ; s'il diffère vraiment de la saisie, annulez la " +
        "modification et faites-la ressaisir.",
    );
  }
}
