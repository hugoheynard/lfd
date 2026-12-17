/** Ce qui reste à exporter par société, et l'historique des fichiers. */
export class ListLedgerExportsQuery {}

/** Un fichier de l'historique, tel qu'il a été généré. */
export class GetLedgerExportFileQuery {
  constructor(readonly exportId: string) {}
}

/** L'export par mois, retiré : il refuse, et dit de recharger l'écran. */
export class ExportMonthlyLedgerQuery {}
