/** Qui a téléchargé, et quand. */
export interface InvoiceDownloadEntry {
  readonly staffId: string;
  readonly at: Date;
}

/** Port de LECTURE du journal des téléchargements. */
export abstract class InvoiceDownloadsReader {
  /** Par pièce, le plus récent d'abord ; une pièce jamais téléchargée est absente. */
  abstract ofInvoices(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly InvoiceDownloadEntry[]>>;
}
