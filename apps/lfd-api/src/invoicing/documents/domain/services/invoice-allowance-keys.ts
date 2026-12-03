/**
 * **Les clés de remise et de frais que le rendu sait nommer**, quand une
 * part de la ventilation n'a pas de libellé figé.
 *
 * Ce sont des valeurs écrites dans les corps émis : elles ne changent plus,
 * et le rendu les lit telles quelles. L'application qui compose les demandes
 * garde les siennes pour écrire ; une clé inconnue d'ici s'imprime brute.
 */
export const COMPANY_DISCOUNT = "company_discount";
export const LOYALTY_VOUCHER = "loyalty_voucher";
export const DELIVERY_STANDARD = "delivery_standard";
export const DELIVERY_FOLLOWS_GOODS = "delivery_follows_goods";
export const LATE_FEE_PREFIX = "late_fee:";
/** Le préfixe de la clé d'une promotion : un identifiant opaque n'est jamais un motif. */
export const BASKET_PROMOTION_PREFIX = "basket_promotion:";
