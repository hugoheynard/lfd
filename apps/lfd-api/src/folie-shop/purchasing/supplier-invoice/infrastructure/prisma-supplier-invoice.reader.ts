import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { dayOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import type { SupplierInvoiceStatus } from "../domain/entities/supplier-invoice.js";
import {
  SupplierInvoiceReader,
  type StoredSupplierInvoice,
  type SupplierInvoiceSummary,
} from "../domain/ports/supplier-invoice.reader.js";
import { INVOICE_PARTS, toSnapshot } from "./supplier-invoice.mapper.js";

const SUPPLIER_NAME = { supplier: { select: { name: true } } } as const;

/** Adaptateur Prisma de la lecture des factures. */
@Injectable()
export class PrismaSupplierInvoiceReader extends SupplierInvoiceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: SupplierInvoiceStatus): Promise<readonly SupplierInvoiceSummary[]> {
    const rows = await this.prisma.folieShopSupplierInvoice.findMany({
      where: { status },
      include: { ...SUPPLIER_NAME, lines: { select: { pieces: true, unitPriceMinor: true } } },
      orderBy: [{ issuedOn: "desc" }, { draftedAt: "desc" }, { id: "desc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      supplierId: row.supplierId,
      supplierName: row.supplier.name,
      number: row.number,
      issuedOn: dayOf(row.issuedOn),
      currencyCode: row.currencyCode,
      status: row.status,
      pieces: row.lines.reduce((sum, line) => sum + line.pieces, 0),
      totalMinor: row.lines.reduce((sum, line) => sum + line.pieces * line.unitPriceMinor, 0),
    }));
  }

  async one(id: string): Promise<StoredSupplierInvoice | null> {
    const row = await this.prisma.folieShopSupplierInvoice.findUnique({
      where: { id },
      include: { ...SUPPLIER_NAME, ...INVOICE_PARTS },
    });
    return row === null ? null : { ...toSnapshot(row), supplierName: row.supplier.name };
  }
}
