import type {
  PricedBuyerKind,
  PromotionBuyerKind,
} from "../../../promotions/domain/promotion-targeting.js";

/**
 * **Le public des promotions d'une commande**
 * (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`, § 3 et § 7) :
 * `guest`, `registered` ou `unknown` (ni invités ni inscrits). Distinct de la
 * porte d'entrée (`OrderBuyerKind`), qui reste `registered` pour toute saisie
 * de l'équipe : une fiche sans compte saisie au comptoir peut recevoir les
 * promotions des invités, ou aucune des deux, selon le réglage du jour de la
 * saisie. Figé sur la commande ; absent, il vaut la porte.
 */
export const ORDER_PROMOTION_BUYER_KINDS = [
  "guest",
  "registered",
  "unknown",
] as const satisfies readonly PromotionBuyerKind[];

/**
 * Le public que chiffre TOUT ce qui prix une commande — passation, devis,
 * révision, complément, reliquat : le public figé s'il y en a un, sinon la
 * porte d'entrée. C'est la seule règle de repli : un lecteur qui chiffre
 * avec `buyerKind` seul rendrait une remise que la saisie a retirée.
 */
export function promotionBuyerKindOf<K extends PricedBuyerKind>(parties: {
  readonly buyerKind: K;
  readonly promotionBuyerKind?: PromotionBuyerKind | null | undefined;
}): K | PromotionBuyerKind {
  return parties.promotionBuyerKind ?? parties.buyerKind;
}

/** La valeur dans le vocabulaire du domaine, ou `null` si elle n'en est pas une. */
export function asOrderPromotionBuyerKind(value: string): PromotionBuyerKind | null {
  return ORDER_PROMOTION_BUYER_KINDS.find((kind) => kind === value) ?? null;
}
