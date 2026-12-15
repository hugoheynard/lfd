import type { RevenueClient } from "@lfd/backoffice-contracts";

import type { RevenueActivityTally } from "../revenue/revenue-activity.js";
import type { DeliveryFeeTally, RevenueTally } from "../revenue/revenue-report.js";
import type { DaySpan, RevenuePeriods } from "../revenue/revenue-periods.js";

/** Ce que le rapport du chiffre d'affaires lit des commandes, déjà additionné. */
export abstract class RevenueReportReader {
  /** Une case par jour, clientèle et acheminement ; un jour sans vente n'en a pas. */
  abstract tallies(span: DaySpan): Promise<readonly RevenueTally[]>;

  /** Les livraisons de chaque période ; une période sans livraison est absente. */
  abstract deliveryFees(periods: RevenuePeriods): Promise<readonly DeliveryFeeTally[]>;

  /**
   * Le CA des commandes portées par une société, par période et code NAF de
   * la société aujourd'hui ; une période sans vente pro est absente.
   */
  abstract activityTallies(periods: RevenuePeriods): Promise<readonly RevenueActivityTally[]>;

  /** Les `limit` premiers clients, par HT décroissant. */
  abstract topClients(span: DaySpan, limit: number): Promise<readonly RevenueClient[]>;
}
