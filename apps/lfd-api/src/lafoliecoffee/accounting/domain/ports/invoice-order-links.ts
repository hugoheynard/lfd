import type { Invoice } from "../../../../invoicing/invoice/domain/entities/invoice.js";
import type { CitedOrder } from "../services/guarded-order-references.js";

/**
 * **Le lien d'une pièce à ses commandes** (`invoice_order`), écrit par
 * l'application dans l'unité de travail de l'émission (`plan-bloc-invoicing.md`,
 * § 3.5, point 3) : la pièce cite des références, l'application sait de
 * quelles commandes elles viennent.
 */
export abstract class InvoiceOrderLinks {
  /**
   * Une ligne par pièce citée, au même rang, avec la commande du bon cité au
   * même rang.
   *
   * @throws {InvoiceAssemblyError} les bons ne sont pas les pièces citées de la pièce.
   */
  abstract link(invoice: Invoice, cited: readonly CitedOrder[]): Promise<void>;
}

/** Les commandes d'une pièce, par rang — ce que `invoice_order` sait d'elle. */
export abstract class InvoiceOrderIdsReader {
  /** Par pièce, ses commandes dans l'ordre de ses pièces citées ; une pièce inconnue est absente. */
  abstract orderIdsOf(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly string[]>>;
}
