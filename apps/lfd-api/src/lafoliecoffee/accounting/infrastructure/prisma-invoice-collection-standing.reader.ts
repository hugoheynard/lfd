import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  InvoiceCollectionStandingReader,
  type InvoiceCollectionStanding,
} from "../domain/ports/invoice-collection-standing.reader.js";

const DAY_LENGTH = 10;

@Injectable()
export class PrismaInvoiceCollectionStandingReader extends InvoiceCollectionStandingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(invoiceId: string): Promise<InvoiceCollectionStanding | null> {
    const row = await this.prisma.invoiceCollection.findUnique({
      where: { invoiceId },
      select: {
        state: true,
        line: { select: { batch: { select: { requestedCollectionDay: true } } } },
      },
    });
    if (row === null) {
      return null;
    }
    // Par la pièce de la ligne, qui reste : un avoir total détache le suivi de son lot.
    const debits = await this.prisma.collectionBatchLineInvoice.count({
      where: { invoiceId, line: { batch: { status: "deposited" }, bankReturn: null } },
    });
    const day = row.line?.batch.requestedCollectionDay ?? null;
    return {
      state: row.state,
      batchCollectionDay: day === null ? null : day.toISOString().slice(0, DAY_LENGTH),
      debited: debits > 0,
    };
  }
}
