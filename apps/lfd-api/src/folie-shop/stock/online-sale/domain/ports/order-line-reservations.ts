import type { StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import type { OrderLineToReserve } from "../../../channels/online-sale.desk.js";

/**
 * Ce que la vente en ligne demande aux réservations : chaque ligne de commande
 * est son propre détenteur, donc se vend, se relâche et se réachemine seule.
 */
export abstract class OrderLineReservations {
  /** Tout ou rien, dans la limite de ce que le web peut voir. */
  abstract place(lines: readonly OrderLineToReserve[], expiresAt: Date | null): Promise<void>;

  /** Consomme ce que la ligne tient, et fait sortir exactement ces pièces. */
  abstract consume(orderLineRef: string, lines: readonly StockPostingLine[]): Promise<void>;
}
