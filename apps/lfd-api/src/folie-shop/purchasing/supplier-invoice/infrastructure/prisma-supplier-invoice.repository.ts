import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { dateColumnOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import type { AcceptedGap, SupplierInvoiceLine } from "../domain/entities/invoice-line.js";
import { SupplierInvoice } from "../domain/entities/supplier-invoice.js";
import { InvoiceNumberTakenError } from "../domain/errors/supplier-invoice-errors.js";
import { sameGap } from "../domain/services/invoice-gaps.js";
import { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import { INVOICE_PARTS, toLine, toSnapshot } from "./supplier-invoice.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de la facture. `load` verrouille sa
 * ligne (`FOR UPDATE`) jusqu'au `COMMIT`. `save` écrit ses lignes d'abord et
 * son état en dernier : validée, la base refuserait ses lignes.
 */
@Injectable()
export class PrismaSupplierInvoiceRepository extends SupplierInvoiceRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<SupplierInvoice | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."supplier_invoice" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopSupplierInvoice.findUnique({
      where: { id },
      include: INVOICE_PARTS,
    });
    return row === null ? null : SupplierInvoice.rehydrate(toSnapshot(row));
  }

  async save(invoice: SupplierInvoice): Promise<void> {
    const { id, supplierId, currencyCode, draftedAt, lines, number, issuedOn, ...state } =
      invoice.toPersistence();
    const kept = { supplierId, currencyCode, draftedAt };
    const details = { number, issuedOn: dateColumnOf(issuedOn) };
    const known = await this.prisma.folieShopSupplierInvoice.count({ where: { id } });
    try {
      if (known === 0) {
        await this.prisma.folieShopSupplierInvoice.create({ data: { id, ...kept, ...details } });
      }
      await this.saveLines(id, lines);
      await this.prisma.folieShopSupplierInvoice.update({
        where: { id },
        data: { ...details, ...state },
      });
    } catch (error: unknown) {
      throw violatedConstraint(error)?.includes("supplier_invoice_number") === true
        ? new InvoiceNumberTakenError(number)
        : error;
    }
  }

  /** Une ligne retirée d'un brouillon disparaît avec ses écarts acceptés : rien ne la cite. */
  private async saveLines(invoiceId: string, lines: readonly SupplierInvoiceLine[]): Promise<void> {
    const gone = { invoiceId, orderItemId: { notIn: lines.map((line) => line.orderItemId) } };
    await this.prisma.folieShopSupplierInvoiceGap.deleteMany({ where: gone });
    await this.prisma.folieShopSupplierInvoiceLine.deleteMany({ where: gone });
    const stored = await this.prisma.folieShopSupplierInvoiceLine.findMany({
      where: { invoiceId },
      include: { acceptedGaps: true },
    });
    const before = new Map(stored.map((row) => [row.orderItemId, row]));
    for (const line of lines) {
      const row = before.get(line.orderItemId);
      const written = row === undefined ? null : toLine(row);
      if (written === null || !sameFigures(written, line)) {
        await this.saveLine(invoiceId, line);
      }
      if (!sameGaps(written?.acceptedGaps ?? [], line.acceptedGaps)) {
        await this.saveGaps(invoiceId, line);
      }
    }
  }

  private async saveLine(invoiceId: string, line: SupplierInvoiceLine): Promise<void> {
    const { orderItemId, position, pieces, unitPriceMinor, settled } = line;
    const columns = {
      position,
      pieces,
      unitPriceMinor,
      orderedPieces: settled?.ordered ?? null,
      receivedPieces: settled?.received ?? null,
      invoicedBeforePieces: settled?.invoicedBefore ?? null,
    };
    await this.prisma.folieShopSupplierInvoiceLine.upsert({
      where: { invoiceId_orderItemId: { invoiceId, orderItemId } },
      create: { invoiceId, orderItemId, ...columns },
      update: columns,
    });
  }

  private async saveGaps(invoiceId: string, line: SupplierInvoiceLine): Promise<void> {
    const { orderItemId, acceptedGaps } = line;
    await this.prisma.folieShopSupplierInvoiceGap.deleteMany({
      where: { invoiceId, orderItemId },
    });
    await this.prisma.folieShopSupplierInvoiceGap.createMany({
      data: acceptedGaps.map((gap) => ({ ...gap, invoiceId, orderItemId })),
    });
  }
}

/** Une facture de cinq cents lignes n'en réécrit qu'une quand une seule change. */
function sameFigures(a: SupplierInvoiceLine, b: SupplierInvoiceLine): boolean {
  return (
    a.position === b.position &&
    a.pieces === b.pieces &&
    a.unitPriceMinor === b.unitPriceMinor &&
    a.settled?.ordered === b.settled?.ordered &&
    a.settled?.received === b.settled?.received &&
    a.settled?.invoicedBefore === b.settled?.invoicedBefore
  );
}

function sameGaps(a: readonly AcceptedGap[], b: readonly AcceptedGap[]): boolean {
  return (
    a.length === b.length &&
    a.every((gap) => b.some((other) => sameGap(gap, other) && gap.reason === other.reason))
  );
}
