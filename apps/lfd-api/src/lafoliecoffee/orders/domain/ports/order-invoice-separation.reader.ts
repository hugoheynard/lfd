import type { OrderInvoiceSeparation } from "../entities/order-invoice-separation.js";

/** Port de **lecture** de la facture à part d'une commande : ce que sa fiche montre. Sans verrou. */
export abstract class OrderInvoiceSeparationReader {
  /** `null` : aucune commande sous cet identifiant. */
  abstract find(orderId: string): Promise<OrderInvoiceSeparation | null>;
}
