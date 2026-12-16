/** Envoie d'un coup tous les fichiers d'une clôture : les télécharger vaut dépôt. */
export class SendCollectionBatchesCommand {
  constructor(
    readonly legalEntityId: string,
    readonly closesAt: Date,
    readonly staffUserId: string,
  ) {}
}
