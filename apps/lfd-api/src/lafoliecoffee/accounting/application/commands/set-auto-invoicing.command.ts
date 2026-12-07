/**
 * Allumer ou éteindre l'émission automatique des factures d'une entité —
 * un geste à part, journalisé à part, sous la clé d'intention de l'écran :
 * un clic rejoué après une bascule inverse ne la défait pas.
 */
export class SetAutoInvoicingCommand {
  constructor(
    readonly legalEntityId: string,
    readonly enabled: boolean,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
