import type { Invoice } from "../../invoice/domain/entities/invoice.js";
import type {
  CreditNoteRequest,
  InvoiceRequest,
} from "../../invoice/domain/entities/invoice-request.js";

/**
 * **Ce qu'une application demande à la facture** (`plan-bloc-invoicing.md`,
 * § 3). Chaque demande s'exécute **dans l'unité de travail de l'appelant** :
 * l'émission la rejoint, et un échec de l'appelant annule la pièce, numéro
 * compris (§ 6).
 *
 * Côté application, une seule classe l'injecte (`OrderInvoiceRequests`) :
 * un test d'architecture le tient.
 */
export abstract class Invoices {
  /**
   * Juge une demande de facture sans rien écrire ni prendre de numéro.
   *
   * @throws {InvoiceRequestRefusedError} les refus des parties, par codes.
   */
  abstract check(request: InvoiceRequest): Promise<void>;

  /**
   * Émet une facture (380) et pose `invoice.issued`.
   *
   * @throws {InvoiceRequestRefusedError} les refus des parties — sans numéro consommé.
   */
  abstract issue(request: InvoiceRequest): Promise<Invoice>;

  /**
   * Émet l'avoir d'un remboursement (381), ventilé par le bloc.
   *
   * @throws {CreditNoteRequestRefusedError} `credit_not_prepaid` ou `credit_exceeds_remaining`,
   *         avant toute écriture.
   */
  abstract credit(request: CreditNoteRequest): Promise<Invoice>;
}
