import type { AdoptionTally } from "../adoption/order-adoption.js";
import type { RevenuePeriods } from "../revenue/revenue-periods.js";

/** Qui a passé les commandes de chaque période, déjà compté. */
export abstract class OrderAdoptionReader {
  /** Une case par période et horizon ; un horizon sans commande est absent. */
  abstract tallies(periods: RevenuePeriods): Promise<readonly AdoptionTally[]>;
}
