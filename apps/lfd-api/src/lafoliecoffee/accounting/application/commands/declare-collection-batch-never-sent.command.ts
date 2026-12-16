/** « Je ne l'ai pas envoyé » : l'équipe a vérifié sur CENET qu'aucune remise n'existe. */
export class DeclareCollectionBatchNeverSentCommand {
  constructor(
    readonly batchId: string,
    readonly staffUserId: string,
  ) {}
}
