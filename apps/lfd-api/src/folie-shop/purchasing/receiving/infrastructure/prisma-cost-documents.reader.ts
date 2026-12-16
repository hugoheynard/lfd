import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  CostDocumentsReader,
  type CostDocument,
  type CostDocumentIds,
} from "../../../stock/channels/purchasing/index.js";

/** Une requête par type de document, quel que soit le lot ; aucun montant n'en sort. */
@Injectable()
export class PrismaCostDocumentsReader extends CostDocumentsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async documentsOf(ids: CostDocumentIds): Promise<ReadonlyMap<string, CostDocument>> {
    const [costs, invoices, returns] = await Promise.all([
      this.prisma.folieShopLandedCost.findMany({
        where: { id: { in: [...ids.landedCostIds] } },
        select: { id: true, shipment: { select: { id: true, reference: true } } },
      }),
      this.prisma.folieShopSupplierInvoice.findMany({
        where: { id: { in: [...ids.supplierInvoiceIds] } },
        select: { id: true, number: true },
      }),
      this.prisma.folieShopSupplierReturn.findMany({
        where: { id: { in: [...ids.supplierReturnIds] } },
        select: { id: true, reference: true },
      }),
    ]);
    return new Map<string, CostDocument>([
      ...costs.map(({ id, shipment }) => [id, { kind: "shipment", ...shipment }] as const),
      ...invoices.map(
        ({ id, number }) => [id, { kind: "supplier_invoice", id, reference: number }] as const,
      ),
      ...returns.map((row) => [row.id, { kind: "supplier_return", ...row }] as const),
    ]);
  }
}
