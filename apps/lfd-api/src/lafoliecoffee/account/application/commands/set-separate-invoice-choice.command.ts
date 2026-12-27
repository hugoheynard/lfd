/**
 * **Ouvre ou ferme « Ce client peut demander une facture à part »** sur la
 * fiche d'un payeur. Acte **staff**, sous le droit d'écriture de la fiche
 * client ; `staffUserId` est l'id de la FICHE, reçu de la porte.
 */
export class SetSeparateInvoiceChoiceCommand {
  constructor(
    readonly companyId: string,
    readonly staffUserId: string,
    readonly enabled: boolean,
  ) {}
}
