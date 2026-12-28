import { weightLabel } from "@lfd/money";

import { DEFAULT_LINE_UNIT } from "../../../event/domain/services/event-line-content.js";
import type { PurchaseOrderLine } from "../value-objects/purchase-order-content.js";

/** « 80 pièces », « 1,5 kg », « 3 plateau » : l'unité libre reste celle qui a été écrite. */
export function lineQuantityText({
  item,
  quantity,
}: Pick<PurchaseOrderLine, "item" | "quantity">): string {
  if (item.kind === "article" && item.saleUnit === "weight") {
    return weightLabel(quantity);
  }
  const unit = item.kind === "free" ? item.unit : DEFAULT_LINE_UNIT;
  const plural = unit === DEFAULT_LINE_UNIT && quantity > 1 ? "s" : "";
  return `${String(quantity)} ${unit}${plural}`;
}
