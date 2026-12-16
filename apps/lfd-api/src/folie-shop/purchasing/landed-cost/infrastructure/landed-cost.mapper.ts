import type { CostReversal } from "../domain/entities/landed-costs.js";

/** La contre-passation d'un frais : ses deux colonnes vont ensemble (la base le tient). */
export function reversalOf(row: {
  readonly reversedAt: Date | null;
  readonly reversalReason: string | null;
}): CostReversal | null {
  return row.reversedAt === null || row.reversalReason === null
    ? null
    : { at: row.reversedAt, reason: row.reversalReason };
}
