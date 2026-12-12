import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  CreditableInvoiceReader,
  type CreditableInvoice,
} from "../domain/ports/creditable-invoice.reader.js";
import { invoicesOfRecords } from "./invoice-records.js";
import { INVOICE_RECORD_INCLUDE, invoiceRecordOf } from "./invoice-record.rows.js";

/** La pièce et les avoirs qui la corrigent, en une requête, rebâtis par `Invoice.restore`. */
@Injectable()
export class PrismaCreditableInvoiceReader extends CreditableInvoiceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async withCreditNotes(invoiceId: string): Promise<CreditableInvoice | null> {
    const rows = await this.prisma.invoice.findMany({
      where: { OR: [{ id: invoiceId }, { correctsInvoiceId: invoiceId }] },
      include: INVOICE_RECORD_INCLUDE,
      orderBy: [{ year: "asc" }, { rank: "asc" }],
    });
    const pieces = await invoicesOfRecords(rows.map(invoiceRecordOf));
    const invoice = pieces.find((piece) => piece.id === invoiceId);
    if (invoice === undefined) {
      return null;
    }
    return { invoice, creditNotes: pieces.filter((piece) => piece.id !== invoiceId) };
  }
}
