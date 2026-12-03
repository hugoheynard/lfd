import type { Invoice } from "../../entities/invoice.js";
import { InvoiceReader } from "../invoice.reader.js";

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
