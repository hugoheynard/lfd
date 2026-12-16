import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { COUNT_SOURCE_TYPE } from "../../count/domain/services/count-posting.js";
import type { StockPostingSource } from "../../ledger/domain/stock-posting-line.js";
import { RECEIPT_SOURCE_TYPE } from "../../receipt/domain/services/receipt-posting.js";
import { TRANSFER_SOURCE_TYPE } from "../../transfer/domain/services/transfer-posting.js";
import { WRITE_OFF_SOURCE_TYPE } from "../../write-off/domain/write-off-facts.js";
import {
  StockDocumentsReader,
  type StockDocument,
} from "../domain/ports/stock-documents.reader.js";

/** Une requête par type de document, quel que soit le lot. */
@Injectable()
export class PrismaStockDocumentsReader extends StockDocumentsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async documentsOf(
    sources: readonly StockPostingSource[],
  ): Promise<ReadonlyMap<string, StockDocument>> {
    const of = (type: string) => ({
      where: { id: { in: sources.filter((source) => source.type === type).map(({ id }) => id) } },
    });
    const numbered = { select: { id: true, reference: true } } as const;
    const [receipts, transfers, counts, writeOffs] = await Promise.all([
      this.prisma.folieShopStockReceipt.findMany({
        ...of(RECEIPT_SOURCE_TYPE),
        select: { id: true, shipmentReference: true },
      }),
      this.prisma.folieShopStockTransfer.findMany({ ...of(TRANSFER_SOURCE_TYPE), ...numbered }),
      this.prisma.folieShopStockCount.findMany({ ...of(COUNT_SOURCE_TYPE), ...numbered }),
      this.prisma.folieShopStockWriteOff.findMany({ ...of(WRITE_OFF_SOURCE_TYPE), ...numbered }),
    ]);
    const documents: readonly StockDocument[] = [
      // Une réception n'a pas de numéro : l'équipe la reconnaît à son conteneur.
      ...receipts.map((row) => ({
        kind: "receipt" as const,
        id: row.id,
        reference: row.shipmentReference,
      })),
      ...transfers.map((row) => ({ kind: "transfer" as const, ...row })),
      ...counts.map((row) => ({ kind: "count" as const, ...row })),
      ...writeOffs.map((row) => ({ kind: "write_off" as const, ...row })),
    ];
    return new Map(documents.map((document) => [document.id, document]));
  }
}
