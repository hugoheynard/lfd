/**
 * « Refaire le fichier » d'une clôture : annule ses lots pas envoyés et les
 * prépare de nouveau. Rend les identifiants des lots neufs.
 */
export class RedoCollectionBatchesCommand {
  constructor(
    readonly legalEntityId: string,
    readonly closesAt: Date,
    /** L'équipe a vérifié sur CENET qu'un fichier déjà téléchargé n'est pas parti. */
    readonly notSentAttested: boolean,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
