import type { InvoiceCollection } from "../entities/invoice-collection.js";

/**
 * Port d'ÉCRITURE de l'encaissement des factures libres.
 *
 * Chaque chargement VERROUILLE ce qu'il rend, dans un ordre unique : lot,
 * virement, « réglée autrement » et avoir se suivent sur la même facture, au
 * lieu de l'encaisser deux fois. À appeler sous `UnitOfWork.run`, après les
 * verrous de l'entité et des commandes.
 */
export abstract class InvoiceCollectionRepository {
  /** Les factures citées ; une facture qui n'est pas au prélèvement est absente. */
  abstract lockAll(invoiceIds: readonly string[]): Promise<readonly InvoiceCollection[]>;

  /** Celles qu'un lot peut prendre : `due` ou `excluded`. */
  abstract lockOpen(): Promise<readonly InvoiceCollection[]>;

  /** Celles que portent les lignes d'un lot. */
  abstract lockBatch(batchId: string): Promise<readonly InvoiceCollection[]>;

  /** Celles que porte UNE ligne : ce qu'un retour bancaire touche. */
  abstract lockLine(batchId: string, rank: number): Promise<readonly InvoiceCollection[]>;

  abstract saveAll(collections: readonly InvoiceCollection[]): Promise<void>;
}
