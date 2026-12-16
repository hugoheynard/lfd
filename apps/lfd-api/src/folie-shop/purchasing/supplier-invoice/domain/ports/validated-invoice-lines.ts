import type { ValidatedInvoiceLine } from "../entities/supplier-invoice-state.js";

/**
 * Les factures **validées** sur des articles de commande, pour en contre-passer
 * une dans l'ordre (`plan-stock.md`, § 4.7). À lire sous le verrou des commandes.
 */
export abstract class ValidatedInvoiceLines {
  abstract on(orderItemIds: readonly string[]): Promise<readonly ValidatedInvoiceLine[]>;
}
