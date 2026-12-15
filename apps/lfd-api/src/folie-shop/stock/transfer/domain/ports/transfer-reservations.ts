import type { StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";

/** Le type de détenteur d'une réservation de transfert : une valeur écrite. */
export const TRANSFER_HOLDER_TYPE = "transfer";

/**
 * Ce qu'un transfert demande aux réservations (`plan-stock.md`, § 5.4, § 5.7).
 * Il en est le détenteur : relâcher et consommer visent toutes les siennes.
 */
export abstract class TransferReservations {
  /** @throws {StockUnavailableError} une ligne dépasse le disponible : rien n'est réservé. */
  abstract hold(
    transferId: string,
    originId: string,
    lines: readonly { readonly sku: string; readonly quantity: number }[],
  ): Promise<void>;

  abstract release(transferId: string): Promise<void>;

  /** Consomme les réservations, et fait partir exactement ces pièces. */
  abstract consume(transferId: string, lines: readonly StockPostingLine[]): Promise<void>;
}
