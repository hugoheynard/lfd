/**
 * **« Le pointage retient la facture »**, allumé ou éteint par la
 * comptabilité (`le-pointage-et-les-rattrapages.md`).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class SetPointageHoldCommand {
  constructor(
    readonly holds: boolean,
    readonly staffUserId: string,
  ) {}
}
