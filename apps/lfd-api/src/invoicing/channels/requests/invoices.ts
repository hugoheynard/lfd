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
 * Une seule classe **par application** l'injecte — `OrderInvoiceRequests`
 * pour La Folie Coffee, `EventInvoiceRequests` pour Folie Event —, chacune
 * tenue par le test d'architecture de son application.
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
   * Pour ce qui se vend sans bon : la facture libre de La Folie Coffee
   * (`plan-facture-libre.md`, § 2.12) et la commande de billets de Folie Event
   * (`folie-event/plan-e5.md`, § 12.5). Une application qui facture des bons
   * passe par `issue`, qui garde les bons.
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
