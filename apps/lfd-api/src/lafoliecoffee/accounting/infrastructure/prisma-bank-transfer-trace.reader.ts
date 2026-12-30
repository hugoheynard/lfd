import { Injectable } from "@nestjs/common";

import { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";
import {
  BankTransferTraceReader,
  type InvoiceTrace,
  type SettledOrderTrace,
} from "../domain/ports/bank-transfer-trace.reader.js";

interface SettledOrderRow {
  readonly order_id: string;
  readonly bank_transfer_id: string;
  readonly invoice_id: string | null;
}

interface InvoiceOrderRow {
  readonly invoice_id: string;
  readonly order_id: string;
  readonly bank_transfer_id: string | null;
}

/**
 * La trace du virement sur les bons. Tables de la comptabilité d'abord :
 * `order_collection.order_id` est opaque, la jointure vers la facture passe
 * par `invoice_order` (une facture 380 par bon) ; le numéro et la sorte de
 * la pièce sont lus au canal de la facture (`InvoiceHeaders`), en un lot.
 */
@Injectable()
export class PrismaBankTransferTraceReader extends BankTransferTraceReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly headers: InvoiceHeaders,
  ) {
    super();
  }

  async settledOrdersSince(since: Date): Promise<readonly SettledOrderTrace[]> {
    const rows = await this.prisma.$queryRaw<readonly SettledOrderRow[]>`
      SELECT oc."order_id", oc."bank_transfer_id", io."invoice_id"
        FROM "public"."order_collection" oc
        LEFT JOIN "public"."invoice_order" io
          ON io."order_id" = oc."order_id" AND io."invoice_type" = ${COMMERCIAL_INVOICE}
       WHERE oc."state" = 'settled_by_transfer'
         AND oc."bank_transfer_id" IS NOT NULL
         AND oc."updated_at" >= ${since}
       ORDER BY oc."order_id"`;
    const invoiced = rows.flatMap((row) => (row.invoice_id === null ? [] : [row.invoice_id]));
    const numberOf = new Map(
      (await this.headers.byIds(invoiced)).map((header) => [header.id, header.number]),
    );
    return rows.map((row) => ({
      orderId: row.order_id,
      bankTransferId: row.bank_transfer_id,
      invoiceId: row.invoice_id,
      invoiceNumber: row.invoice_id === null ? null : (numberOf.get(row.invoice_id) ?? null),
    }));
  }

  /**
   * Les bons de chaque facture que le virement doit régler : un bon
   * `nothing_due` n'a rien à régler, il n'y figure pas — sans quoi la facture
   * mixte (50 € + 0 €) imputée se lirait `allocation_order_not_settled`.
   */
  async invoicesOf(invoiceIds: readonly string[]): Promise<readonly InvoiceTrace[]> {
    if (invoiceIds.length === 0) {
      return [];
    }
    const invoices = (await this.headers.byIds(invoiceIds))
      .filter((header) => header.type === COMMERCIAL_INVOICE)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (invoices.length === 0) {
      return [];
    }
    const rows = await this.prisma.$queryRaw<readonly InvoiceOrderRow[]>`
      SELECT io."invoice_id", io."order_id", oc."bank_transfer_id"
        FROM "public"."invoice_order" io
        LEFT JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
       WHERE io."invoice_id" = ANY(${invoices.map((header) => header.id)}::text[])
         AND (oc."state" IS NULL OR oc."state" <> 'nothing_due')
       ORDER BY io."invoice_id", io."position"`;
    const manual = await this.prisma.manualInvoice.findMany({
      where: { invoiceId: { in: invoices.map((header) => header.id) } },
      select: { invoiceId: true, collection: { select: { bankTransferId: true } } },
    });
    const manualOf = new Map(manual.map((row) => [row.invoiceId, row]));
    const traces = new Map<
      string,
      Omit<InvoiceTrace, "invoiceId" | "orders"> & { orders: InvoiceTrace["orders"][number][] }
    >(
      invoices.map((header) => {
        const row = manualOf.get(header.id);
        const collection = row?.collection ?? null;
        return [
          header.id,
          {
            number: header.number,
            orders: [],
            standalone: row !== undefined,
            ...(collection === null
              ? {}
              : { collection: { settledByTransferId: collection.bankTransferId } }),
          },
        ];
      }),
    );
    for (const row of rows) {
      traces.get(row.invoice_id)?.orders.push({
        orderId: row.order_id,
        settledByTransferId: row.bank_transfer_id,
      });
    }
    return [...traces].map(([invoiceId, trace]) => ({ invoiceId, ...trace }));
  }
}
