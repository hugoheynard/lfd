import type { Invoice } from "../../invoice/domain/entities/invoice.js";
import type {
  CreditNoteRequest,
  InvoiceRequest,
  StandaloneInvoiceRequest,
} from "../../invoice/domain/entities/invoice-request.js";

/**
 * **Ce qu'une application demande à la facture** (`le-bloc-invoicing.md`,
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
   * Émet une facture (380) **sans bon** — ni référence de bon, ni bon de
   * livraison —, au corps v3, et pose `invoice.issued`, comme `issue`.
   * Réservée à la facture libre (`plan-facture-libre.md`, § 2.12) : une
   * application qui facture des bons passe par `issue`, qui garde les bons.
   *
   * @throws {InvoiceRequestRefusedError} les refus des parties — sans numéro consommé.
   */
  abstract issueStandalone(request: StandaloneInvoiceRequest): Promise<Invoice>;

  /**
   * Émet l'avoir d'un remboursement (381), ventilé par le bloc.
   *
   * @throws {CreditNoteRequestRefusedError} `credit_not_prepaid` ou `credit_exceeds_remaining`,
   *         avant toute écriture.
   */
  abstract credit(request: CreditNoteRequest): Promise<Invoice>;
}
