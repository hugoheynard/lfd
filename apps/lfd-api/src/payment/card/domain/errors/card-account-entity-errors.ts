import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du rattachement d'un compte d'encaissement à une société. Chaque
 * message nomme le cas et le geste de sortie : il est lu par qui règle les
 * comptes, sans le code sous les yeux.
 */

/** Le compte nommé dans l'adresse n'est pas au registre du code. */
export class CardAccountNotDeclaredError extends ResourceNotFoundError {
  constructor(account: string) {
    super(
      "card_account.not_declared",
      `Le compte d'encaissement « ${account} » n'existe pas : choisissez un compte de la liste. ` +
        "Un compte neuf se déclare d'abord dans le code, avec ses trois secrets.",
    );
  }
}

/** La société nommée dans l'adresse n'existe pas, même archivée. */
export class LinkedEntityNotFoundError extends ResourceNotFoundError {
  constructor(legalEntityId: string) {
    super(
      "card_account.entity_not_found",
      `La société « ${legalEntityId} » n'existe pas : rechargez la page et choisissez-la dans la liste.`,
    );
  }
}

/** La société existe mais est archivée : elle n'encaisse plus rien. */
export class ArchivedEntityNotLinkableError extends BusinessError {
  constructor(account: string, entityName: string) {
    super(
      "card_account.entity_archived",
      `La société « ${entityName} » est archivée : le compte « ${account} » ne peut pas y être ` +
        "rattaché. Sortez-la des archives d'abord, ou choisissez une société en service.",
    );
  }
}

/**
 * Le compte nommé pour encaisser n'est pas rattaché à la société qui vend :
 * `payment` n'encaisse pas pour une société par le compte d'une autre.
 */
export class CardAccountNotLinkedToEntityError extends BusinessError {
  constructor(account: string, legalEntityId: string) {
    super(
      "card_account.not_linked_to_entity",
      `Le compte d'encaissement « ${account} » n'est pas rattaché à la société ` +
        `« ${legalEntityId} » : il ne peut pas encaisser pour elle. Rattachez le compte à la ` +
        "société dans les comptes d'encaissement du back-office (droit « payment_accounts »), " +
        "ou choisissez un compte déjà rattaché.",
    );
  }
}

/**
 * Le compte nommé est rattaché, mais ses trois secrets ne sont pas posés dans
 * l'environnement : il ne peut créer aucune intention.
 */
export class CardAccountNotReadyError extends BusinessError {
  constructor(account: string) {
    super(
      "card_account.not_ready",
      `Le compte d'encaissement « ${account} » n'est pas prêt : ses trois secrets ne sont pas ` +
        "posés sur le serveur. Choisissez un autre compte de la société, ou demandez à " +
        "l'administrateur technique de poser ses secrets avant de vendre par carte.",
    );
  }
}
