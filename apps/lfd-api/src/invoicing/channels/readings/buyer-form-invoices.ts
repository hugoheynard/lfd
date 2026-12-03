import type { InvoiceHeader } from "./invoice-record.js";

/** Le filtre : les formes juridiques figées de l'acheteur, la société, les pièces écartées. */
export interface BuyerFormInvoicesQuery {
  /** Les formes juridiques figées (`buyer.legalForm`) retenues. */
  readonly legalForms: readonly string[];
  /** `null` : toutes les sociétés. */
  readonly legalEntityId: string | null;
  /** Les pièces que l'appelant écarte (déjà traitées chez lui). */
  readonly exceptIds: readonly string[];
}

/**
 * **Les factures (380) dont l'acheteur a l'une de ces formes juridiques** —
 * la page « Chorus Pro » (les organismes publics). Ce qui est « public » est
 * jugé par l'appelant, qui en donne la liste.
 */
export abstract class BuyerFormInvoices {
  /** Par jour d'émission puis numéro. */
  abstract commercialOf(query: BuyerFormInvoicesQuery): Promise<readonly InvoiceHeader[]>;
}
