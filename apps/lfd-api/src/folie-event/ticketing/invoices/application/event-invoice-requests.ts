import { Injectable } from "@nestjs/common";

import type { Invoice } from "../../../../invoicing/channels/body/index.js";
import {
  Invoices,
  StandaloneCreditNotes,
  type StandaloneCreditNoteRequest,
  type StandaloneInvoiceRequest,
} from "../../../../invoicing/channels/requests/index.js";
import { FOLIE_EVENT_ISSUING_APPLICATION } from "../domain/purchase-invoice-buyer.js";

/**
 * **La porte unique de Folie Event vers la facture** (`plan-e5.md`, § 6.6 et
 * § 12.5 ; `le-bloc-invoicing.md`, § 2.2) : la seule classe de l'application
 * qui injecte `Invoices` et `StandaloneCreditNotes` — un test d'architecture
 * le tient. Chaque pièce qu'elle demande est vendue par Folie Event
 * (`folie-event`) : l'application ne peut pas l'oublier, ni en prendre une
 * autre.
 *
 * Une commande de billets n'a pas de bon : sa facture passe par
 * `issueStandalone`, son avoir par `StandaloneCreditNotes`. Toutes deux
 * rejoignent l'unité de travail de l'appelant, numéro compris.
 */
@Injectable()
export class EventInvoiceRequests {
  constructor(
    private readonly invoices: Invoices,
    private readonly creditNotes: StandaloneCreditNotes,
  ) {}

  /**
   * @throws {InvoiceRequestRefusedError} les refus des parties — sans numéro consommé.
   * @throws ce que l'agrégat refuse d'autre — sans numéro consommé.
   */
  issue(request: Omit<StandaloneInvoiceRequest, "issuingApplication">): Promise<Invoice> {
    return this.invoices.issueStandalone({
      ...request,
      issuingApplication: FOLIE_EVENT_ISSUING_APPLICATION,
    });
  }

  /** @throws {StandaloneCreditNoteRefusedError} par code. */
  credit(request: StandaloneCreditNoteRequest): Promise<Invoice> {
    return this.creditNotes.credit(request);
  }
}
