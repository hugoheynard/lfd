import type { ComposedInvoiceSeller } from "../services/invoice-seller-composition.js";

/**
 * **Le vendeur d'une facture, lu par l'émission** dans l'unité de travail de
 * l'appelant (`plan-bloc-invoicing.md`, § 3.1) : l'application ne le compose
 * plus, elle nomme l'entité.
 */
export abstract class InvoiceSellerSource {
  /**
   * @returns `null` : aucune société sous cet identifiant.
   * @throws {EntityCannotCollectError} la société ne peut pas encaisser.
   * @throws {InvoiceIssuerMissingError} l'entité existe sans sa ligne de facturation.
   */
  abstract sellerOf(legalEntityId: string): Promise<ComposedInvoiceSeller | null>;
}
