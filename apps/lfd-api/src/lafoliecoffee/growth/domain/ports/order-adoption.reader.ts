import type { AdoptionTally } from "../adoption/order-adoption.js";
import type { AdoptionAccountTally, AdoptionDayTally } from "../adoption/order-adoption-trend.js";
import type { DaySpan, RevenuePeriods } from "../revenue/revenue-periods.js";

/** Qui a passé les commandes de chaque période, déjà compté. */
export abstract class OrderAdoptionReader {
  /** Une case par période et horizon ; un horizon sans commande est absent. */
  abstract tallies(periods: RevenuePeriods): Promise<readonly AdoptionTally[]>;

  /** Une case par jour de passation et horizon ; un jour sans commande est absent. */
  abstract dayTallies(span: DaySpan): Promise<readonly AdoptionDayTally[]>;

  /**
   * Pour chaque horizon, les `limit` clients dont l'équipe a passé le plus de
   * commandes sur la durée. Un client qui commande toujours seul n'y est pas.
   */
  abstract topTeamAccounts(span: DaySpan, limit: number): Promise<readonly AdoptionAccountTally[]>;
}
