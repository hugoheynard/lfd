import { Injectable } from "@nestjs/common";

import { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CREDIT_NOTE } from "../../../invoicing/invoice/domain/entities/invoice.types.js";
import type { TransferInvoice } from "../domain/entities/received-bank-transfer.js";
import { TransferInvoicesReader } from "../domain/ports/transfer-invoices.reader.js";
import { invoicePaymentMeansSchema } from "../../../invoicing/invoice/infrastructure/invoice-json.schema.js";
import { invoicePayerName } from "./invoice-payer-name.js";
import {
  invoicesAsI,
  PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I,
  SETTLING_TRANSFER_OF_INVOICE_I,
} from "./transfer-trace.sql.js";

interface TransferTraceRow {
  readonly id: string;
  readonly order_ids: readonly string[];
  readonly settled_by_transfer_id: string | null;
  readonly payer_moved_to_transfer: boolean;
}

/**
 * Les factures qu'un virement va régler : la tête au canal de la facture,
 * puis, en UNE requête sur les tables de la comptabilité, ses bons dans
 * l'ordre et le virement que ses bons citent déjà (la trace de la
 * facturation).
 */
@Injectable()
export class PrismaTransferInvoicesReader extends TransferInvoicesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly headers: InvoiceHeaders,
  ) {
    super();
  }

  async ofIds(invoiceIds: readonly string[]): Promise<readonly TransferInvoice[]> {
    const headers = await this.headers.byIds(invoiceIds);
    if (headers.length === 0) {
      return [];
    }
    const traces = await this.prisma.$queryRaw<readonly TransferTraceRow[]>`
      SELECT i."id",
             ARRAY(SELECT io."order_id"
                     FROM "public"."invoice_order" io
                    WHERE io."invoice_id" = i."id"
                    ORDER BY io."position") AS order_ids,
             ${SETTLING_TRANSFER_OF_INVOICE_I} AS settled_by_transfer_id,
             ${PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I} AS payer_moved_to_transfer
        FROM ${invoicesAsI(headers)}`;
    const traceOf = new Map(traces.map((trace) => [trace.id, trace]));
    return headers.map((header) => {
      const trace = traceOf.get(header.id);
      return {
        invoiceId: header.id,
        number: header.number,
        legalEntityId: header.legalEntityId,
        payerCompanyId: header.payerCompanyId,
        payerName: invoicePayerName(header.id, header.buyer),
        paymentMeansCode:
          invoicePaymentMeansSchema.safeParse(header.paymentMeans).data?.code ?? null,
        payerMovedToTransfer: trace?.payer_moved_to_transfer ?? false,
        isCreditNote: header.type === CREDIT_NOTE,
        remainingCents: header.totalTtcCents - (header.prepaidCents ?? 0),
        settledByTransferId: trace?.settled_by_transfer_id ?? null,
        orderIds: trace?.order_ids ?? [],
      };
    });
  }
}
