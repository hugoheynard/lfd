import type { StockLocationKind } from "../../../location/domain/entities/stock-location.js";
import type { StockValueSnapshot } from "../../../ledger/domain/entities/stock-value.js";

/** Les pièces d'un article à un emplacement. */
export interface HeldPieces {
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: StockLocationKind;
  readonly pieces: number;
}

/** La valeur tenue d'un article, et où sont ses pièces, lues au même instant. */
export interface StockHolding extends StockValueSnapshot {
  /** Dans un ordre fixe, qu'un changement de nom ne bouge pas. */
  readonly held: readonly HeldPieces[];
}

/**
 * La valeur tenue et sa place (`plan-stock.md`, § 9.3), en une requête : lues
 * en deux, un mouvement entre les deux ferait répartir la valeur sur des
 * pièces qu'elle ne compte pas. Une ligne par article et par emplacement : la
 * taille du catalogue la borne, pas l'histoire du stock.
 */
export abstract class StockHoldingsReader {
  /** Les articles qui ont au moins une pièce, par SKU. */
  abstract all(): Promise<readonly StockHolding[]>;

  /** `null` : l'article n'est jamais entré. */
  abstract one(sku: string): Promise<StockHolding | null>;
}
