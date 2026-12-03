import type { InvoiceRecord } from "../../../invoicing/channels/readings/invoice-record.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { Invoice } from "../domain/entities/invoice.js";
import { toInvoice } from "./invoice.mapper.js";

/**
 * **Les pièces du canal de la facture, rebâties en agrégats** : le bloc rend
 * le corps figé, l'application y joint ses bons (`invoice_order`, sa table)
 * et relit le tout par `Invoice.restore`. Une requête pour le lot, quel que
 * soit le nombre de pièces ; l'ordre des pièces est celui du canal.
 *
 * @throws {UnreadableInvoiceError} une pièce illisible, jamais rendue à moitié.
 */
export async function invoicesOfRecords(
  prisma: PrismaService,
  records: readonly InvoiceRecord[],
): Promise<Invoice[]> {
  if (records.length === 0) {
    return [];
  }
  const links = await prisma.invoiceOrder.findMany({
    where: { invoiceId: { in: records.map((record) => record.id) } },
    select: { invoiceId: true, orderId: true, position: true },
    orderBy: { position: "asc" },
  });
  return records.map((record) =>
    toInvoice({
      ...record,
      corrects:
        record.correctedInvoiceNumber === null ? null : { number: record.correctedInvoiceNumber },
      orders: links.filter((link) => link.invoiceId === record.id),
    }),
  );
}

/** Une pièce du canal, ou `null`, rebâtie en agrégat. */
export async function invoiceOfRecord(
  prisma: PrismaService,
  record: InvoiceRecord | null,
): Promise<Invoice | null> {
  if (record === null) {
    return null;
  }
  const [invoice] = await invoicesOfRecords(prisma, [record]);
  return invoice ?? null;
}
