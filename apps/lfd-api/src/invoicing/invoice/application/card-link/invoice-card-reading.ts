import { Injectable } from "@nestjs/common";

import type { Invoice } from "../../domain/entities/invoice.js";
import type { InvoiceCardSettlement } from "../../domain/entities/invoice-card-settlement.js";
import { InvoiceNotFoundError } from "../../domain/errors/invoice-not-found.error.js";
import { CreditableInvoiceReader } from "../../domain/ports/creditable-invoice.reader.js";
import { InvoiceCardSettlementRepository } from "../../domain/ports/invoice-card-settlement.repository.js";
import { invoiceCardDueOf, type InvoiceCardDue } from "../../domain/services/invoice-card-due.js";

/** Une facture, ses avoirs, son règlement par carte et ce qu'elle doit encore. */
export interface InvoiceCardPosition {
  readonly invoice: Invoice;
  readonly settlement: InvoiceCardSettlement | null;
  readonly due: InvoiceCardDue;
}

/**
 * **Ce que le sujet `invoice` lit d'une facture**, pour le lien et pour
 * l'encaissement : la pièce et ses avoirs (une requête), puis son règlement.
 * Sous le verrou de la facture quand l'appelant l'a pris.
 */
@Injectable()
export class InvoiceCardReading {
  constructor(
    private readonly creditable: CreditableInvoiceReader,
    private readonly settlements: InvoiceCardSettlementRepository,
  ) {}

  /** @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant. */
  async positionOf(invoiceId: string): Promise<InvoiceCardPosition> {
    const found = await this.creditable.withCreditNotes(invoiceId);
    if (found === null) {
      throw new InvoiceNotFoundError(invoiceId);
    }
    const settlement = await this.settlements.load(invoiceId);
    return {
      invoice: found.invoice,
      settlement,
      due: invoiceCardDueOf(found.invoice, found.creditNotes, settlement?.amountCents ?? 0),
    };
  }
}
