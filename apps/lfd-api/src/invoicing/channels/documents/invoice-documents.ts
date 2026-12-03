import type { InvoiceDocument } from "../../documents/application/invoice-document-support.js";

/**
 * **Le PDF d'une pièce émise** (`plan-bloc-invoicing.md`, § 4) : rendu une
 * fois, rangé, puis relu. L'abonné de l'application qui envoie « Votre
 * facture » l'appelle **avant** d'envoyer l'e-mail.
 *
 * Le contrôle d'accès est à l'appelant : le bloc ne sait pas qui a le droit
 * de lire une pièce.
 */
export abstract class InvoiceDocuments {
  /**
   * Idempotent : une pièce déjà rendue rend son PDF rangé, sans rien refaire.
   *
   * @returns le PDF ; `null` si la pièce n'existe pas ou si le rendu a échoué (journalisé).
   */
  abstract ensureRendered(invoiceId: string): Promise<InvoiceDocument | null>;
}
