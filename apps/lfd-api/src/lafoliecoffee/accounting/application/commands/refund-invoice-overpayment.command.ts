/**
 * **Rembourser le trop-perçu d'une facture réglée par carte** (plan
 * `plan-facture-payee-par-lien.md`, § 8 et § 9.1 B3) — le geste de sortie
 * de la cloche « trop-perçu » : le paiement rend ce qui dépasse le reste dû
 * de la facture.
 */
export class RefundInvoiceOverpaymentCommand {
  constructor(
    readonly invoiceId: string,
    /** La fiche du staff qui rembourse : l'intention est à elle seule. */
    readonly staffUserId: string,
    /** La clé d'intention de l'écran : un second clic de même clé ne rembourse pas deux fois. */
    readonly intentKey: string,
  ) {}
}
