/**
 * **Ce que le panier sait répondre au commerce.** Le seul point d'entrée du
 * bloc `shop-cart` pour un autre bloc.
 *
 * - « lesquels de ces articles sont dans un panier ? » — {@link ShopCartSkuUsage} ;
 * - « quels paniers les sociétés composent-elles ? » — {@link OpenCompanyCarts} ;
 * - « vide ce panier de société » — {@link CompanyCartEmptying}.
 */
export { ShopCartSkuUsage } from "./shop-cart-sku-usage.js";
export {
  OpenCompanyCarts,
  OPEN_COMPANY_CARTS_LIMIT,
  type OpenCompanyCart,
} from "./open-company-carts.js";
export { CompanyCartEmptying } from "./company-cart-emptying.js";
