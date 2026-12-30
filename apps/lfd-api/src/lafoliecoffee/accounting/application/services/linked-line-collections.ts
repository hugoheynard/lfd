import { Injectable } from "@nestjs/common";

import { InvoiceCollection } from "../../domain/entities/invoice-collection.js";
import { InvoiceCollectionRepository } from "../../domain/ports/invoice-collection.repository.js";
import { LineCollections, type LineCollection } from "../../domain/ports/line-collections.js";
import { OrderCollectionRepository } from "../../domain/ports/order-collection.repository.js";

/** Les deux suivis réunis : par commande, et par facture libre. */
@Injectable()
export class LinkedLineCollections extends LineCollections {
  constructor(
    private readonly orders: OrderCollectionRepository,
    private readonly invoices: InvoiceCollectionRepository,
  ) {
    super();
  }

  async ofBatch(batchId: string): Promise<readonly LineCollection[]> {
    return [...(await this.orders.ofBatch(batchId)), ...(await this.invoices.lockBatch(batchId))];
  }

  async ofLine(batchId: string, rank: number): Promise<readonly LineCollection[]> {
    return [
      ...(await this.orders.ofLine(batchId, rank)),
      ...(await this.invoices.lockLine(batchId, rank)),
    ];
  }

  async saveAll(collections: readonly LineCollection[]): Promise<void> {
    await this.orders.saveAll(
      collections.flatMap((item) => (item instanceof InvoiceCollection ? [] : [item])),
    );
    await this.invoices.saveAll(
      collections.flatMap((item) => (item instanceof InvoiceCollection ? [item] : [])),
    );
  }
}
