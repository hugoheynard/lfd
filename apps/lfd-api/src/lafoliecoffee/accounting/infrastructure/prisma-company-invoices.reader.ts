import { Injectable } from "@nestjs/common";

import { PayerInvoices } from "../../../invoicing/channels/readings/payer-invoices.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { Invoice } from "../../../invoicing/invoice/domain/entities/invoice.js";
import { CompanyInvoicesReader } from "../domain/ports/company-invoices.reader.js";
import { invoicesOfRecords } from "../../../invoicing/invoice/infrastructure/invoice-records.js";

/**
 * Le mur de « Mes factures » : `payer_company_id` = la société, OU un bon de
 * la pièce (`invoice_order`) passé par elle (`orders.company_id`). La
 * jointure `invoice_order` × `orders` est à l'application
 * (`visibleInvoiceIds`) ; le canal de la facture applique « payeur ou
 * ajoutée » (`PayerInvoices`).
 */
@Injectable()
export class PrismaCompanyInvoicesReader extends CompanyInvoicesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payerInvoices: PayerInvoices,
  ) {
    super();
  }

  async visibleTo(companyId: string, onlyIds?: readonly string[]): Promise<readonly Invoice[]> {
    const records = await this.payerInvoices.of({
      payerRef: companyId,
      alsoIds: await this.visibleInvoiceIds(companyId, null),
      ...(onlyIds === undefined ? {} : { onlyIds }),
    });
    // Les plus récentes d'abord : le canal rend l'ordre croissant des numéros.
    return (await invoicesOfRecords(records)).reverse();
  }

  async oneVisibleTo(invoiceId: string, companyId: string): Promise<Invoice | null> {
    const records = await this.payerInvoices.of({
      payerRef: companyId,
      alsoIds: await this.visibleInvoiceIds(companyId, invoiceId),
      onlyIds: [invoiceId],
    });
    const [invoice] = await invoicesOfRecords(records);
    return invoice ?? null;
  }

  /** Les pièces qui portent au moins un bon de la société (une seule si `invoiceId`). */
  private async visibleInvoiceIds(
    companyId: string,
    invoiceId: string | null,
  ): Promise<readonly string[]> {
    const rows = await this.prisma.$queryRaw<readonly { readonly invoice_id: string }[]>`
      SELECT DISTINCT io."invoice_id"
        FROM "public"."invoice_order" io
        JOIN "public"."orders" o ON o."id" = io."order_id"
       WHERE o."company_id" = ${companyId}
         AND (${invoiceId}::text IS NULL OR io."invoice_id" = ${invoiceId})`;
    return rows.map((row) => row.invoice_id);
  }
}
