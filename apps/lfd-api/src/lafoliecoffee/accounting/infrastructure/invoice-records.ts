import type { InvoiceRecord } from "../../../invoicing/channels/readings/invoice-record.js";
import type { Invoice } from "../domain/entities/invoice.js";
import { toInvoice } from "./invoice.mapper.js";

/**
 * **Les pièces du canal de la facture, rebâties en agrégats** : le bloc rend
 * le corps figé, pièces citées comprises, et l'application le relit par
 * `Invoice.restore`. L'ordre des pièces est celui du canal.
 *
 * @throws {UnreadableInvoiceError} une pièce illisible, jamais rendue à moitié.
 */
export function invoicesOfRecords(records: readonly InvoiceRecord[]): Promise<Invoice[]> {
  return Promise.resolve(
    records.map((record) =>
      toInvoice({
        ...record,
        corrects:
          record.correctedInvoiceNumber === null ? null : { number: record.correctedInvoiceNumber },
      }),
    ),
  );
}

/** Une pièce du canal, ou `null`, rebâtie en agrégat. */
export async function invoiceOfRecord(record: InvoiceRecord | null): Promise<Invoice | null> {
  if (record === null) {
    return null;
  }
  const [invoice] = await invoicesOfRecords([record]);
  return invoice ?? null;
}
