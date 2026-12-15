import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import type { StockPostingLine } from "../../ledger/domain/stock-posting-line.js";

/** Des pièces d'un SKU, d'une adresse à une autre du même emplacement. */
export interface BinMoveLine {
  readonly sku: string;
  readonly fromBinId: string;
  readonly toBinId: string;
  readonly quantity: number;
}

export class SameBinError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_bin_move.same_bin",
      `« ${sku} » est déjà à cette adresse : choisissez une autre adresse d'arrivée.`,
    );
  }
}

/**
 * Le rangement (`plan-stock.md`, § 5.2). Pour l'en-ligne, les adresses sont
 * celles de son entrepôt, et seules ses pièces à lui bougent.
 *
 * @throws {SameBinError} une ligne part d'où elle arrive.
 */
export function binMovePosting(
  locationId: string,
  lines: readonly BinMoveLine[],
): readonly StockPostingLine[] {
  return lines.map(({ sku, fromBinId, toBinId, quantity }) => {
    if (fromBinId === toBinId) {
      throw new SameBinError(sku);
    }
    return {
      kind: "move",
      reason: "bin_move",
      itemRef: sku,
      quantity,
      from: { locationId, binId: fromBinId },
      to: { locationId, binId: toBinId },
    };
  });
}
