import type { FiscalPeriod } from "../fiscal-period.js";
import type { FiscalSale } from "../fiscal-sale.js";

/**
 * **Les ventes d'origine d'une société sur une période** (`plan-e5.md`,
 * § 6.5), lues dans `folie_event` seul, la société dans chaque `where`. Une
 * ligne par billet d'origine, dans l'ordre de l'émission.
 */
export abstract class FiscalSalesReader {
  abstract of(legalEntityId: string, period: FiscalPeriod): Promise<readonly FiscalSale[]>;
}
