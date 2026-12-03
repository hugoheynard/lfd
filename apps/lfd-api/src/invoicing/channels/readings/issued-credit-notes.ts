import type { InvoiceHeader } from "./invoice-record.js";

/**
 * **Les avoirs émis dans une période** — l'export des ventes : au compte, un
 * avoir est le seul signe qu'une vente pro a été réduite.
 */
export abstract class IssuedCreditNotes {
  /** Bornes incluses (`AAAA-MM-JJ`, validées par l'appelant), par jour puis numéro. */
  abstract issuedBetween(fromDay: string, toDay: string): Promise<readonly InvoiceHeader[]>;
}
