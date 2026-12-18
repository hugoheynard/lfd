/**
 * Commande **staff** : inscrire explicitement, au comptoir, une fiche
 * particulier invitée — prénom et téléphone ; nom et e-mail facultatifs.
 *
 * Retourne l'identifiant de la fiche créée.
 */
export class RegisterCounterParticularCommand {
  constructor(
    readonly staffUserId: string,
    readonly identity: {
      readonly firstName: string;
      readonly lastName?: string | undefined;
      readonly email?: string | undefined;
      readonly phone: string;
    },
    readonly intentKey: string,
  ) {}
}
