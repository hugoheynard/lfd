/**
 * **L'équipe met une commande à part, ou la rend à la facture habituelle**
 * (plan `plan-facturer-une-commande-a-part.md`, § 3), tant que rien n'est
 * facturé. `staffUserId` est l'id de la FICHE, reçu de la porte.
 */
export class SetOrderInvoiceSeparationCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    readonly separate: boolean,
  ) {}
}
