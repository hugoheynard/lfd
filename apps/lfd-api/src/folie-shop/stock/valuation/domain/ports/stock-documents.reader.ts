import type { StockPostingSource } from "../../../ledger/domain/stock-posting-line.js";

/** Un document du stock qu'une perte ou un écart cite. */
export interface StockDocument {
  readonly kind: "receipt" | "transfer" | "count" | "write_off";
  readonly id: string;
  readonly reference: string;
}

/** Le numéro des documents du stock, par lot de sources. */
export abstract class StockDocumentsReader {
  /** Par identifiant de source ; une source qui n'est pas du stock n'a pas d'entrée. */
  abstract documentsOf(
    sources: readonly StockPostingSource[],
  ): Promise<ReadonlyMap<string, StockDocument>>;
}
