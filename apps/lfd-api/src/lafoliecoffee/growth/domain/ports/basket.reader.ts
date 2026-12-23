import type { BasketClientele } from "@lfd/backoffice-contracts";

import type {
  BasketFigureTally,
  BasketLineTally,
  BasketProductTally,
} from "../basket/basket-tallies.js";
import type { DaySpan } from "../revenue/revenue-periods.js";

/**
 * Ce que la vue Panier moyen lit des commandes, déjà additionné, sur le
 * périmètre du chiffre d'affaires. Les cases portent le rang de leur fenêtre
 * dans `spans` ; les fenêtres ne se recouvrent pas.
 */
export abstract class BasketReader {
  /** Les commandes de chaque fenêtre, au total puis par taille de panier. */
  abstract figures(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly BasketFigureTally[]>;

  /** Le montant des articles de chaque fenêtre, par famille seulement. */
  abstract familyLines(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly BasketLineTally[]>;

  /** Le même montant, par article et par taille de panier. */
  abstract productLines(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly BasketProductTally[]>;
}
