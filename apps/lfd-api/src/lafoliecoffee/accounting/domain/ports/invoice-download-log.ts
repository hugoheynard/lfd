/** Un téléchargement du PDF d'une pièce par un membre du staff. */
export interface InvoiceDownload {
  readonly id: string;
  readonly invoiceId: string;
  readonly staffId: string;
  readonly at: Date;
}

/**
 * Port d'ÉCRITURE du journal des téléchargements : un registre d'ajouts,
 * jamais modifié (le déclencheur de la table le refuse).
 */
export abstract class InvoiceDownloadLog {
  abstract record(downloads: readonly InvoiceDownload[]): Promise<void>;
}
