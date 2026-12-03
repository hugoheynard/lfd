import { Buffer } from "node:buffer";

import { CustomerDocumentStore } from "../../../platform/storage/customer-document-store.js";
import type { StoredDocument } from "../../../platform/storage/document-store.js";
import type { Invoice } from "../../invoice/domain/entities/invoice.js";
import { recordOf } from "../../invoice/infrastructure/__tests__/invoice-rows.js";
import { InvoiceById } from "../readings/invoice-by-id.js";
import type { InvoiceRecord } from "../readings/invoice-record.js";
import { PayerInvoices, type PayerInvoicesQuery } from "../readings/payer-invoices.js";

/** Les pièces en mémoire, servies comme les lectures nommées les rendent. */
function recordsOf(invoices: readonly Invoice[]): InvoiceRecord[] {
  return invoices.map((invoice) => {
    const notes = invoices.filter((other) => other.toState().correctedInvoiceId === invoice.id);
    return recordOf(invoice, invoice.toState().correctedInvoiceNumber, notes.length);
  });
}

/** `InvoiceById` sur une mémoire de pièces. */
export class MemoryInvoiceById extends InvoiceById {
  constructor(private readonly invoices: readonly Invoice[]) {
    super();
  }
  byId(invoiceId: string): Promise<InvoiceRecord | null> {
    return Promise.resolve(
      recordsOf(this.invoices).find((record) => record.id === invoiceId) ?? null,
    );
  }
  byIds(invoiceIds: readonly string[]): Promise<readonly InvoiceRecord[]> {
    return Promise.resolve(
      recordsOf(this.invoices).filter((record) => invoiceIds.includes(record.id)),
    );
  }
}

/** `PayerInvoices` sur une mémoire de pièces : le payeur, plus les pièces ajoutées. */
export class MemoryPayerInvoices extends PayerInvoices {
  constructor(private readonly invoices: readonly Invoice[]) {
    super();
  }
  of(query: PayerInvoicesQuery): Promise<readonly InvoiceRecord[]> {
    return Promise.resolve(
      recordsOf(this.invoices).filter(
        (record) =>
          (record.payerCompanyId === query.payerRef || query.alsoIds.includes(record.id)) &&
          (query.onlyIds === undefined || query.onlyIds.includes(record.id)),
      ),
    );
  }
}

/** Le seau des pièces gardées, en mémoire — sans `delete`, comme le port. */
export class MemoryKeptStore extends CustomerDocumentStore {
  readonly objects = new Map<string, StoredDocument>();
  readonly saved: string[] = [];

  save(key: string, document: StoredDocument): Promise<string> {
    this.saved.push(key);
    this.objects.set(key, document);
    return Promise.resolve(key);
  }

  readonly readKeys: string[] = [];

  read(key: string): Promise<Buffer> {
    this.readKeys.push(key);
    const found = this.objects.get(key);
    return found === undefined
      ? Promise.reject(new Error(`objet absent : ${key}`))
      : Promise.resolve(Buffer.from(found.bytes));
  }

  readIfPresent(key: string): Promise<Buffer | null> {
    return Promise.resolve(this.objects.get(key)?.bytes ?? null);
  }
}
