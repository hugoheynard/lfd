/**
 * **Le règlement voulu à la passation** (plan
 * `plan-commandes-a-zero-et-offertes.md`, § 2.1) : `account` au compte,
 * `card` par carte — ce que `requiresCardFor` a décidé, avant que
 * `deferPayment()` ne passe toute commande à zéro en `not_required`.
 *
 * C'est lui qui fait d'une commande de société ramenée à zéro par une remise
 * une vente AU COMPTE (facturée, pointée) plutôt qu'un panier gratuit.
 * `null` sur toute commande d'avant la colonne : elle garde son régime. Figé
 * à la passation (`orders_intended_settlement_frozen`).
 */
export const INTENDED_SETTLEMENTS = ["account", "card"] as const;

export type IntendedSettlement = (typeof INTENDED_SETTLEMENTS)[number];
