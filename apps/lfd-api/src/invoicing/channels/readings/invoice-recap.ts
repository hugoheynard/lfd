import type { InvoiceRecord } from "./invoice-record.js";

/** **Les pièces émises entre deux jours** — le récapitulatif du mois. */
export abstract class InvoiceRecap {
  /** `fromDay` inclus, `toDay` exclu (`AAAA-MM-JJ`), par jour d'émission puis numéro. */
  abstract issuedBetween(fromDay: string, toDay: string): Promise<readonly InvoiceRecord[]>;
}
