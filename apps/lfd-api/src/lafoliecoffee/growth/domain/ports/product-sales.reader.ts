import type { BasketClientele } from "@lfd/backoffice-contracts";

import type {
  GoodsTally,
  ProductClientsTally,
  ProductSalesTally,
} from "../product-sales/product-sales-report.js";
import type { DaySpan, RevenuePeriods } from "../revenue/revenue-periods.js";

/**
 * Ce que les ventes par produit lisent des lignes de commande, déjà
 * additionné, sur le périmètre du chiffre d'affaires. `clientele` nulle :
 * toutes les commandes.
 */
export abstract class ProductSalesReader {
  /** Une case par produit et par période ; un produit sans vente sur une période n'y a pas de case. */
  abstract productTallies(
    periods: RevenuePeriods,
    clientele: BasketClientele | null,
  ): Promise<readonly ProductSalesTally[]>;

  /** Le CA marchandises HT de chaque période, la définition de la page Chiffre d'affaires. */
  abstract goodsTallies(
    periods: RevenuePeriods,
    clientele: BasketClientele | null,
  ): Promise<readonly GoodsTally[]>;

  /** Les clients de chaque produit vendu sur la fenêtre. */
  abstract clientsTallies(
    span: DaySpan,
    clientele: BasketClientele | null,
  ): Promise<readonly ProductClientsTally[]>;

  /** Les SKU déjà vendus avant ce jour (`AAAA-MM-JJ`, exclu). */
  abstract soldBefore(day: string, clientele: BasketClientele | null): Promise<readonly string[]>;
}
