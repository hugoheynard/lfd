import type { StockValue } from "../../ledger/domain/entities/stock-value.js";
import type { SourceMovement } from "../../ledger/domain/ports/source-movements.reader.js";
import type { WriteOffLine } from "../domain/entities/write-off.js";
import type { WriteOffDetail } from "../domain/ports/write-off.reader.js";
import { weightOf } from "./write-off-support.js";

/** Ce qu'une perte vaut, pour qui l'approuve. */
export interface WriteOffValueView extends Omit<WriteOffDetail, "lines"> {
  readonly lines: readonly (WriteOffLine & { readonly valueMillicents: bigint })[];
  readonly totalMillicents: bigint;
}

/** Écrite, sa valeur est celle du registre ; avant, elle se pèse au coût moyen du moment. */
export function writeOffValueView(
  detail: WriteOffDetail,
  values: ReadonlyMap<string, StockValue>,
  posted: readonly SourceMovement[],
): WriteOffValueView {
  const lines = detail.lines.map((line) => {
    const written = posted.filter((leg) => leg.binId === line.binId && leg.itemRef === line.sku);
    const valueMillicents =
      detail.status === "posted"
        ? -written.reduce((sum, leg) => sum + leg.valueMillicents, 0n)
        : weightOf([line], values);
    return { ...line, valueMillicents };
  });
  return {
    ...detail,
    lines,
    totalMillicents: lines.reduce((sum, line) => sum + line.valueMillicents, 0n),
  };
}
