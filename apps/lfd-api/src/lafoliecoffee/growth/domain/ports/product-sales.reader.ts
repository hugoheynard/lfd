import type { GoodsTally, ProductSalesTally } from "../product-sales/product-sales-report.js";
import type { RevenuePeriods } from "../revenue/revenue-periods.js";

/**
 * Ce que les ventes par produit lisent des lignes de commande, déjà
 * additionné, sur le périmètre du chiffre d'affaires.
 */
export abstract class ProductSalesReader {
  /** Une case par produit et par période ; un produit sans vente sur une période n'y a pas de case. */
  abstract productTallies(periods: RevenuePeriods): Promise<readonly ProductSalesTally[]>;

  /** Le CA marchandises HT de chaque période, la définition de la page Chiffre d'affaires. */
  abstract goodsTallies(periods: RevenuePeriods): Promise<readonly GoodsTally[]>;
}
