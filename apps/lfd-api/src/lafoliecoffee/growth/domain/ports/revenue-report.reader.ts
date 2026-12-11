import type { RevenueClient } from "@lfd/backoffice-contracts";

import type { DeliveryFeeTally, RevenueTally } from "../revenue/revenue-report.js";
import type { DaySpan, RevenuePeriods } from "../revenue/revenue-periods.js";

/** Ce que le rapport du chiffre d'affaires lit des commandes, déjà additionné. */
export abstract class RevenueReportReader {
  /** Une case par jour, clientèle et acheminement ; un jour sans vente n'en a pas. */
  abstract tallies(span: DaySpan): Promise<readonly RevenueTally[]>;

  /** Les livraisons de chaque période ; une période sans livraison est absente. */
  abstract deliveryFees(periods: RevenuePeriods): Promise<readonly DeliveryFeeTally[]>;

  /** Les `limit` premiers clients, par HT décroissant. */
  abstract topClients(span: DaySpan, limit: number): Promise<readonly RevenueClient[]>;
}
