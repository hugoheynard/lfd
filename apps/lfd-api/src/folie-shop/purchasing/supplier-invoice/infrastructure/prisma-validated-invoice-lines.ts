import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ValidatedInvoiceLine } from "../domain/entities/supplier-invoice-state.js";
import { ValidatedInvoiceLines } from "../domain/ports/validated-invoice-lines.js";

@Injectable()
export class PrismaValidatedInvoiceLines extends ValidatedInvoiceLines {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async on(orderItemIds: readonly string[]): Promise<readonly ValidatedInvoiceLine[]> {
    const rows = await this.prisma.folieShopSupplierInvoiceLine.findMany({
      where: { orderItemId: { in: [...orderItemIds] }, supplierInvoice: { status: "validated" } },
      select: {
        invoiceId: true,
        orderItemId: true,
        invoicedBeforePieces: true,
        supplierInvoice: { select: { number: true, validatedAt: true } },
      },
    });
    return rows.flatMap(({ invoicedBeforePieces, supplierInvoice, ...line }) =>
      // Une facture validée porte toujours les deux (la validation les écrit ensemble).
      invoicedBeforePieces === null || supplierInvoice.validatedAt === null
        ? []
        : [
            {
              ...line,
              number: supplierInvoice.number,
              validatedAt: supplierInvoice.validatedAt,
              invoicedBefore: invoicedBeforePieces,
            },
          ],
    );
  }
}
