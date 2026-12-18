/**
 * Commande **staff** : ajouter, au comptoir, l'adresse e-mail d'une fiche
 * particulier qui n'en a pas.
 */
export class AddCounterParticularEmailCommand {
  constructor(
    readonly staffUserId: string,
    readonly userId: string,
    readonly email: string,
    readonly intentKey: string,
  ) {}
}
