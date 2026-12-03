/** « J'ai téléchargé le PDF de ces pièces » — dit par l'écran après un PDF ou un zip. */
export class RecordInvoiceDownloadCommand {
  constructor(
    readonly invoiceIds: readonly string[],
    readonly staffUserId: string,
    /** La clé d'intention de l'écran : un rejeu du même clic n'écrit pas une seconde fois. */
    readonly intentKey: string,
  ) {}
}
