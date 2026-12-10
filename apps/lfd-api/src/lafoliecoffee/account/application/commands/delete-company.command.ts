/**
 * Commande **staff** : supprimer un compte qui n'a jamais commandé
 * (« Supprimer le compte »). Une suppression douce : rien n'est effacé, le statut ne
 * bouge pas.
 */
export class DeleteCompanyCommand {
  constructor(
    readonly companyId: string,
    /** Le motif, obligatoire : c'est lui qu'on relit avant de restaurer le compte. */
    readonly reason: string,
    /** Qui supprime : la fiche staff, signée sur la ligne de la société. */
    readonly staffUserId: string,
  ) {}
}
