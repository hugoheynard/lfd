import type { OrderInvoiceSeparation } from "../entities/order-invoice-separation.js";

/**
 * Port d'**écriture** de la facture à part d'une commande — il prend et rend
 * l'agrégat {@link OrderInvoiceSeparation}.
 *
 * `lock` prend les verrous de lignes `orders` que prend aussi l'émission de la
 * facture (`OrderRowsLock`), dans le même ordre : le geste passe avant (les bons
 * sortent de la facture en cours) ou après (ils sont facturés, et il est refusé).
 */
export abstract class OrderInvoiceSeparationRepository {
  /**
   * Verrouille la commande, ses compléments et ses reliquats transformés, puis
   * les relit ; `null` si elle est inconnue.
   */
  abstract lock(orderId: string): Promise<OrderInvoiceSeparation | null>;

  /** Écrit les marques que l'agrégat demande ; rien s'il n'a pas changé. */
  abstract save(separation: OrderInvoiceSeparation): Promise<void>;
}
