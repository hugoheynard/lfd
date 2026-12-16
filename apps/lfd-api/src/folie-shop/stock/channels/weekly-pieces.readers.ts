import type { StockDayRange } from "./stock-valuation.reader.js";

/** Des pièces d'un SKU sur une semaine ISO, tous emplacements confondus. */
export interface WeeklyPieces {
  readonly sku: string;
  /** Le lundi de la semaine, un jour de Paris. */
  readonly monday: string;
  readonly pieces: number;
}

/**
 * **Ce qui s'est vendu entre deux jours de Paris**, par lot de SKU
 * (`plan-stock.md`, § 10.3 bis). Une vente de boutique compte le jour où elle
 * a eu lieu. Une requête ; aucune valeur.
 */
export abstract class SoldPiecesReader {
  /** Bornes comprises ; une semaine sans vente n'a pas d'entrée. */
  abstract soldOver(skus: readonly string[], days: StockDayRange): Promise<readonly WeeklyPieces[]>;
}

/**
 * **Ce que les réceptions ont fait entrer entre deux jours de Paris**, abîmé
 * compris, par lot de SKU (`plan-stock.md`, § 10.3 bis). Une requête.
 */
export abstract class ReceivedPiecesReader {
  /** Bornes comprises ; une semaine sans entrée n'a pas d'entrée. */
  abstract receivedOver(
    skus: readonly string[],
    days: StockDayRange,
  ): Promise<readonly WeeklyPieces[]>;
}
