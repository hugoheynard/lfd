/**
 * Le refus (409) d'une passation dont le cadeau n'est plus disponible
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C6). Rien n'est écrit
 * ni débité ; le même panier renvoyé sans `expectedGiftOfferId` passe, sans
 * cadeau.
 *
 * Hors de `order.ts`, qui importe zod, pour la même raison que
 * `seen-total.values.ts` : la boutique lira ce code au démarrage.
 */
export const ORDER_GIFT_EXHAUSTED = "orders.gift_exhausted";
