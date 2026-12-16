import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { Journal } from "../../../../platform/journal/journal.js";
import { DISCREPANCY_SUBJECT } from "../domain/discrepancy-facts.js";
import type { StockDiscrepancy } from "../domain/entities/stock-discrepancy.js";
import type { StockDiscrepancyRepository } from "../domain/ports/stock-discrepancy.repository.js";

/** Enregistre un écart et inscrit son fait, cité par son SKU. */
export async function saveDiscrepancy(
  ports: { readonly discrepancies: StockDiscrepancyRepository; readonly journal: Journal },
  discrepancy: StockDiscrepancy,
  type: JournalFactType,
  detail: Readonly<Record<string, unknown>>,
): Promise<void> {
  await ports.discrepancies.save(discrepancy);
  await ports.journal.append({
    type,
    subjectType: DISCREPANCY_SUBJECT,
    subjectId: discrepancy.id,
    payload: {
      subjectLabel: discrepancy.sku,
      locationId: discrepancy.locationId,
      pieces: discrepancy.pieces,
      ...detail,
    },
  });
}
