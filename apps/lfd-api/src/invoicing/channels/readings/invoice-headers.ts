import type { InvoiceHeader } from "./invoice-record.js";

/**
 * **La tête de plusieurs pièces, par identifiant** — numéro, sorte, société,
 * jours, totaux, payeur, prépayé, pièce corrigée.
 *
 * Pour qui tient déjà ses identifiants dans ses propres tables (le lot de
 * prélèvement, le dépôt Chorus, le devis de période, la facture du mois) :
 * il lit ses tables, en tire les identifiants, et demande ici en un lot —
 * une jointure entre ses tables et celles du bloc se coupe ainsi en deux.
 */
export abstract class InvoiceHeaders {
  /** Les têtes trouvées, dans l'ordre des numéros ; un identifiant inconnu est absent. */
  abstract byIds(invoiceIds: readonly string[]): Promise<readonly InvoiceHeader[]>;
}
