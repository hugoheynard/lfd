/**
 * **Les clés des remises de document** (BG-20) que le bloc sait nommer : ce
 * sont des valeurs écrites dans le corps des pièces, elles ne se renomment
 * pas. Le bloc les publie et l'application les importe pour composer ses
 * remises — une seule copie, que le rendu et l'émetteur lisent pareillement.
 */

/** La remise client — et celle d'une remise sans promotion. */
export const COMPANY_DISCOUNT_KEY = "company_discount";
/** Le préfixe de la clé d'une promotion : un identifiant opaque n'est jamais un motif. */
export const BASKET_PROMOTION_PREFIX = "basket_promotion:";
/** La remise de plafond d'un remplacement d'article : sa clé, et son libellé à défaut du figé. */
export const CEILING_DISCOUNT_KEY = "substitution_ceiling";

/** La clé de la remise de plafond d'UN complément de remplacement : « substitution_ceiling:CMD-… ». */
export function substitutionCeilingKey(supplementReference: string): string {
  return `${CEILING_DISCOUNT_KEY}:${supplementReference}`;
}
