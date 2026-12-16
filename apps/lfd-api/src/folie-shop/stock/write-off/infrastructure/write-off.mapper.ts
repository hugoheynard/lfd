import type {
  FolieShopStockWriteOff as WriteOffRow,
  FolieShopStockWriteOffLine as LineRow,
  Prisma,
} from "../../../../platform/database/client/client.js";
import type { WriteOffSnapshot } from "../domain/entities/write-off.js";

export const WRITE_OFF_PARTS = {
  lines: { orderBy: [{ binCode: "asc" }, { itemRef: "asc" }] },
} satisfies Prisma.FolieShopStockWriteOffInclude;

export function toSnapshot({
  lines,
  ...row
}: WriteOffRow & { readonly lines: readonly LineRow[] }): WriteOffSnapshot {
  return {
    ...row,
    lines: lines.map(({ binId, binCode, itemRef, quantity }) => ({
      ...{ binId, binCode, quantity },
      sku: itemRef,
    })),
  };
}
