import type { PurchaseInvoiceBuyer } from "../purchase-invoice-buyer.js";

/**
 * **La facture de cet acheteur pourra-t-elle s'émettre ?** (`plan-e5.md`,
 * § 12.5) — jugé au passage à « payer », avant d'engager l'argent : le
 * vendeur et l'acheteur, sans rien écrire ni prendre de numéro. Rend les
 * refus en phrases ; vide, la facture partira.
 */
export abstract class BuyerInvoicing {
  abstract refusalsOf(
    legalEntityId: string,
    buyer: PurchaseInvoiceBuyer,
  ): Promise<readonly string[]>;
}
