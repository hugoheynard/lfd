/**
 * L'état des rattrapages d'une commande, pour sa fiche
 * (`plan-rattrapages-dans-commandes.md`, lot R2).
 */
export class GetOrderAdjustmentStateQuery {
  constructor(
    readonly orderId: string,
    /** La fiche de l'appelant : la marque `mine` de la proposition. */
    readonly staffUserId: string,
  ) {}
}
