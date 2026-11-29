/**
 * **« Retirer »** sa propre proposition (`le-pointage-et-les-rattrapages.md`) : rien n'a lieu, la facture du client n'est plus retenue par elle.
 */
export class WithdrawProposalCommand {
  constructor(
    readonly proposalId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
  ) {}
}
