import type { StockPlace, StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import type { TransferLine, TransferPick } from "../entities/transfer-state.js";

/** La source des mouvements d'un transfert au registre : une valeur écrite. */
export const TRANSFER_SOURCE_TYPE = "transfer";

/** Ce qui part : chaque adresse prélevée, vers le transit (`plan-stock.md`, § 5.7). */
export function departureLines(
  originId: string,
  picks: readonly TransferPick[],
  transit: StockPlace,
): readonly StockPostingLine[] {
  return picks
    .filter((pick) => pick.quantity > 0)
    .map(({ binId, sku, quantity }) => ({
      kind: "move",
      reason: "transfer_out",
      itemRef: sku,
      quantity,
      from: { locationId: originId, binId },
      to: transit,
    }));
}

/**
 * Ce qui arrive, et ce qui manque : le compté passe du transit à la
 * destination, le perdu sort du transit. Les deux vident le transit de ce
 * transfert, exactement.
 */
export function arrivalLines(
  lines: readonly TransferLine[],
  transit: StockPlace,
  receiving: StockPlace,
): readonly StockPostingLine[] {
  return lines.flatMap(({ sku, received, lost }): readonly StockPostingLine[] => [
    ...(received !== null && received > 0
      ? [
          {
            kind: "move",
            reason: "transfer_in",
            itemRef: sku,
            quantity: received,
            from: transit,
            to: receiving,
          } as const,
        ]
      : []),
    ...(lost !== null && lost > 0
      ? [
          {
            kind: "exit",
            reason: "write_off",
            itemRef: sku,
            quantity: lost,
            place: transit,
          } as const,
        ]
      : []),
  ]);
}
