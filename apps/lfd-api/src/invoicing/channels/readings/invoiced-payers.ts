/** Un payeur facturé, tel que sa plus ancienne pièce le nomme. */
export interface InvoicedPayer {
  readonly payerCompanyId: string;
  /** La raison sociale figée sur cette pièce. */
  readonly legalName: string;
  readonly siren: string;
}

/**
 * **Les sociétés qu'une application a facturées** — sans les acheteurs
 * ponctuels, qui ont leur compte dès leur création —, toutes sociétés émettrices
 * confondues, du plus anciennement facturé au plus récent. L'identité est
 * celle de la pièce : elle ne suit pas la fiche du client.
 */
export abstract class InvoicedPayers {
  /** @throws {UnreadableInvoiceError} un acheteur hors schéma : rien n'est rendu à moitié. */
  abstract of(issuingApplication: string): Promise<readonly InvoicedPayer[]>;
}
