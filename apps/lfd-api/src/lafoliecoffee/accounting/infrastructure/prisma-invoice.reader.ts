import { Injectable } from "@nestjs/common";

import { EntityYearInvoices } from "../../../invoicing/channels/readings/entity-year-invoices.js";
import { InvoiceById } from "../../../invoicing/channels/readings/invoice-by-id.js";
import { PayerInvoices } from "../../../invoicing/channels/readings/payer-invoices.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { Invoice } from "../domain/entities/invoice.js";
import { InvoiceReader } from "../domain/ports/invoice.reader.js";
import { invoiceOfRecord, invoicesOfRecords } from "./invoice-records.js";

/**
 * Relit les factures émises par le canal de la facture (`InvoiceById`,
 * `PayerInvoices`, `EntityYearInvoices`), puis `Invoice.restore` — aucun montant recalculé. Les
 * bons de chaque pièce sont lus dans `invoice_order`, la table de
 * l'application.
 */
@Injectable()
export class PrismaInvoiceReader extends InvoiceReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoiceById: InvoiceById,
    private readonly payerInvoices: PayerInvoices,
    private readonly entityYearInvoices: EntityYearInvoices,
  ) {
    super();
  }

  async byId(invoiceId: string): Promise<Invoice | null> {
    return invoiceOfRecord(this.prisma, await this.invoiceById.byId(invoiceId));
  }

  async byPayer(payerCompanyId: string): Promise<readonly Invoice[]> {
    const records = await this.payerInvoices.of({ payerRef: payerCompanyId, alsoIds: [] });
    return invoicesOfRecords(this.prisma, records);
  }

  async byEntityAndYear(legalEntityId: string, year: number): Promise<readonly Invoice[]> {
    return invoicesOfRecords(this.prisma, await this.entityYearInvoices.of(legalEntityId, year));
  }
}
