/** Qui a téléchargé, et quand. */
export interface InvoiceDownloadEntry {
  readonly staffId: string;
  readonly at: Date;
}

/**
 * Le journal des téléchargements d'une pièce par le staff, que le récap du
 * mois affiche : le bloc l'écrit (`RecordInvoiceDownload`) et le publie.
 */
export abstract class InvoiceDownloads {
  /** Par pièce, le plus récent d'abord ; une pièce jamais téléchargée est absente. */
  abstract ofInvoices(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly InvoiceDownloadEntry[]>>;
}
