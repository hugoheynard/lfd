import { Injectable } from "@nestjs/common";

import { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { InvoiceCollectionState } from "../domain/entities/invoice-collection.js";
import { InvoiceCollectionRepository } from "../domain/ports/invoice-collection.repository.js";
import {
  ManualCollectionCandidatesReader,
  type CollectableManualInvoice,
} from "../domain/ports/manual-collection-candidates.reader.js";

/**
 * Les factures libres ouvertes : leur état dans la comptabilité, leur société
 * et leur client au canal de la facture.
 */
@Injectable()
export class PrismaManualCollectionCandidatesReader extends ManualCollectionCandidatesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly collections: InvoiceCollectionRepository,
    private readonly headers: InvoiceHeaders,
  ) {
    super();
  }

  async open(legalEntityId: string, lock: boolean): Promise<readonly CollectableManualInvoice[]> {
    const states = lock ? await this.locked() : await this.read();
    if (states.length === 0) {
      return [];
    }
    const headers = await this.headers.byIds(states.map((state) => state.invoiceId));
    const payerOf = new Map(
      headers
        .filter((header) => header.legalEntityId === legalEntityId)
        .map((header) => [header.id, header.payerCompanyId]),
    );
    return states.flatMap((collection) => {
      const payerId = payerOf.get(collection.invoiceId);
      return payerId === undefined
        ? []
        : [
            {
              invoiceId: collection.invoiceId,
              number: collection.invoiceNumber,
              payerId,
              issuedAt: collection.issuedAt,
              amountCents: collection.amountCents,
              collection,
            },
          ];
    });
  }

  private async locked(): Promise<readonly InvoiceCollectionState[]> {
    return (await this.collections.lockOpen()).map((invoice) => invoice.toPersistence());
  }

  private read(): Promise<readonly InvoiceCollectionState[]> {
    return this.prisma.invoiceCollection.findMany({
      where: { state: { in: ["due", "excluded"] } },
      orderBy: { invoiceId: "asc" },
    });
  }
}
