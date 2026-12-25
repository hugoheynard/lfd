import { ORDER_GIFT_EXHAUSTED } from "@lfd/contracts";

import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Le cadeau annoncé ne tient plus à l'écriture (**409**) —
 * `documentation/promotions/plan-cadeaux-de-commande.md`, C6.
 *
 * Rien n'est écrit, l'intention de paiement est rendue, et la clé
 * d'idempotence aussi : le même panier, renvoyé, se recompose sur ce qui reste.
 */
export class OrderGiftExhaustedError extends BusinessError {
  constructor() {
    super(
      ORDER_GIFT_EXHAUSTED,
      "Le cadeau annoncé avec cette commande n'est plus disponible, ou plus en même quantité. " +
        "Rien n'a été enregistré ni débité : vérifiez la commande, puis validez-la à nouveau.",
    );
  }
}

/**
 * La ligne offerte tomberait sur un article que la commande porte déjà : elle
 * n'a qu'une ligne par article. L'offre l'écarte avant ; l'atteindre est un bug.
 */
export class GiftArticleAlreadyOrderedError extends TechnicalError {
  constructor(sku: string) {
    super(
      "orders.gift_article_already_ordered",
      `L'article offert ${sku} est déjà commandé : la commande ne peut pas en porter deux lignes.`,
    );
  }
}
