import type {
  StockPostingLine,
  StockPostingSource,
} from "../../../ledger/domain/stock-posting-line.js";

/**
 * L'écriture au registre, vue des réservations : la consommation fait
 * sortir les pièces par la porte unique du stock (`PostStockMovementsCommand`),
 * dans la transaction où elle consomme. Un port plutôt que le bus : le
 * handler ne dépend que de ce geste.
 */
export abstract class StockPostings {
  abstract post(source: StockPostingSource, lines: readonly StockPostingLine[]): Promise<void>;
}
