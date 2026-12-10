/** Commande **staff** : restaurer un compte supprimé. Il revient dans les listes, son statut intact. */
export class RestoreCompanyCommand {
  constructor(readonly companyId: string) {}
}
