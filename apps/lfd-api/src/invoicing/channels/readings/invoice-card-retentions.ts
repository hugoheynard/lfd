/** Ce qu'une facture réglée par son lien garde du paiement, et ce qui l'a réglée. */
export interface InvoiceCardRetention {
  readonly invoiceId: string;
  readonly number: string;
  /** Le paiement par carte qui l'a réglée, opaque pour le bloc. */
  readonly cardPaymentId: string;
  /**
   * Ce que la facture doit garder de ce paiement : TTC + arrondi − avoirs
   * émis, jamais négatif. Au-delà, l'encaissé est un trop-perçu.
   */
  readonly keptCents: number;
}

/**
 * **Combien une facture réglée par carte garde de son paiement** (plan
 * `plan-facture-payee-par-lien.md`, § 9.1 B3) — la lecture que le geste
 * « Rembourser le trop-perçu » compose avec ce que le paiement peut encore
 * rendre. La règle du reste dû est celle du lien (`invoiceCardDueOf`) : le
 * bloc la dit, l'application ne la recopie pas.
 */
export abstract class InvoiceCardRetentions {
  /**
   * `null` : la pièce n'est pas une facture à payer par carte, ou aucun
   * paiement ne l'a réglée.
   *
   * @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant.
   */
  abstract of(invoiceId: string): Promise<InvoiceCardRetention | null>;
}
