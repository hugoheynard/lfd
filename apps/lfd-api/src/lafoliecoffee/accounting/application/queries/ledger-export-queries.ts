/**
 * L'**export comptable du mois** (journal VE3) : les factures et avoirs émis
 * par une société sur un mois civil, en écritures équilibrées, pour le
 * cabinet (`documentation/comptabilite/facturation/export-comptable-ve3.md`).
 */
export class ExportLedgerQuery {
  constructor(
    readonly legalEntityId: string,
    readonly year: number,
    /** De 1 à 12, forme validée par le contrôleur. */
    readonly month: number,
  ) {}
}
