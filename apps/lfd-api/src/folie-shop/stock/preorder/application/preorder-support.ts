import type { Journal } from "../../../../platform/journal/journal.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import type { CapChange } from "../domain/entities/preorder-quota.js";
import {
  PREORDER_SUBJECT,
  preorderSubjectId,
  type PREORDER_FACTS,
} from "../domain/preorder-facts.js";

/** Inscrit un changement de contingent, cité par son SKU. */
export function inscribeCap(
  journal: Journal,
  type: (typeof PREORDER_FACTS)["opened" | "capChanged" | "closed"],
  online: StockLocation,
  sku: string,
  { from, to }: CapChange,
): Promise<void> {
  return journal.append({
    type,
    subjectType: PREORDER_SUBJECT,
    subjectId: preorderSubjectId(online.id, sku),
    payload: { subjectLabel: sku, locationId: online.id, location: online.name, from, to },
  });
}
