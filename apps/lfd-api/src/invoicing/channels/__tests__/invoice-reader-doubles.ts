import { Buffer } from "node:buffer";

import { CustomerDocumentStore } from "../../../platform/storage/customer-document-store.js";
import type { StoredDocument } from "../../../platform/storage/document-store.js";
import type { Invoice } from "../../invoice/domain/entities/invoice.js";
import { InvoiceReader } from "../../invoice/domain/ports/invoice.reader.js";

/** Les pièces en mémoire, lues comme le canal les rend. */
export class MemoryInvoiceReader extends InvoiceReader {
  constructor(private readonly invoices: readonly Invoice[]) {
    super();
  }
  byId(invoiceId: string): Promise<Invoice | null> {
    return Promise.resolve(this.invoices.find((invoice) => invoice.id === invoiceId) ?? null);
  }
  byPayer(payerCompanyId: string): Promise<readonly Invoice[]> {
    return Promise.resolve(
      this.invoices.filter((invoice) => invoice.toState().buyer.companyId === payerCompanyId),
    );
  }
  byEntityAndYear(): Promise<readonly Invoice[]> {
    return Promise.resolve(this.invoices);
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
