import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus d'un bon **à montant facturable nul** (plan
 * `plan-commandes-a-zero-et-offertes.md`, § 2.1). Lus par la comptabilité,
 * sans le code sous les yeux.
 */

/**
 * Un geste d'argent (régler autrement, imputer un virement, remonter son
 * montant) sur un bon qui n'a rien à régler. `nothing_due` est terminal :
 * aucune transition n'en part.
 */
export class NothingDueOrderError extends BusinessError {
  constructor(readonly orderId: string) {
    super(
      "accounting.collection.nothing_due",
      `Cette commande n'a rien à régler : son montant facturable est nul (commande ${orderId}). Si elle doit être payée, l'annuler et la repasser.`,
    );
  }
}

/**
 * Un montant d'encaissement nul ou négatif hors de `nothing_due` : un bon à
 * zéro ne se prélève pas, il passe par `OrderCollection.nothingDue` ou
 * `becomeNothingDue`. Image de la contrainte `order_collection_amount`.
 */
export class CollectionAmountNotPositiveError extends DomainError {
  constructor(
    readonly orderId: string,
    readonly amountCents: number,
  ) {
    super(
      "accounting.collection.amount_not_positive",
      `Le montant à encaisser de la commande ${orderId} doit être positif (reçu ${amountCents} centimes) : une commande à montant nul n'a rien à régler et ne se prélève pas.`,
    );
  }
}
