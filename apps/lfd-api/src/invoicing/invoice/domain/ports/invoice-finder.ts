/** Ce qu'on cherche : un morceau de numéro, ou un total TTC exact. */
export type InvoiceCriterion = { readonly numberPart: string } | { readonly totalTtcCents: number };

export interface FoundInvoice {
  readonly id: string;
  readonly number: string;
  /** `380` facture, `381` avoir. */
  readonly type: string;
  readonly buyerName: string;
  readonly issuedOn: Date;
  readonly totalTtcCents: number;
}

/** Port de **lecture** : les pièces émises qui répondent à une recherche, la plus récente d'abord. */
export abstract class InvoiceFinder {
  abstract search(criterion: InvoiceCriterion, limit: number): Promise<readonly FoundInvoice[]>;
}
