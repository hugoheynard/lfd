/** Génère le fichier des pièces et des ventes jamais exportées d'une société. */
export class GenerateLedgerExportCommand {
  constructor(
    readonly legalEntityId: string,
    /** La dernière pièce du PREMIER fichier de la société ; `null` ensuite. */
    readonly upTo: string | null,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
