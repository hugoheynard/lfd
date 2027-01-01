import {
  InvoicePaymentDeclarationLog,
  InvoicePaymentDeclarationsReader,
  type InvoicePaymentDeclaration,
} from "../invoice-payment-declarations.js";

/** Le registre en mémoire : ce qu'on y inscrit se relit, le plus récent d'abord. */
export class MemoryDeclarations extends InvoicePaymentDeclarationLog {
  readonly rows: InvoicePaymentDeclaration[] = [];

  record(declaration: InvoicePaymentDeclaration): Promise<void> {
    this.rows.push(declaration);
    return Promise.resolve();
  }

  /** L'autre port, sur les mêmes lignes. */
  reader(): InvoicePaymentDeclarationsReader {
    return new MemoryDeclarationsReader(this.rows);
  }
}

class MemoryDeclarationsReader extends InvoicePaymentDeclarationsReader {
  constructor(private readonly rows: readonly InvoicePaymentDeclaration[]) {
    super();
  }

  ofInvoices(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly InvoicePaymentDeclaration[]>> {
    return Promise.resolve(
      new Map(
        invoiceIds.map((id) => [id, this.rows.filter((row) => row.invoiceId === id).reverse()]),
      ),
    );
  }
}
