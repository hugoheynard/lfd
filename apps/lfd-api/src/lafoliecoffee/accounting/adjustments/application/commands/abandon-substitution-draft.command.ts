/**
 * **Abandonner le brouillon d'« Un article remplacé »** de la commande
 * (`plan-prix-du-remplacement.md`, § 6.4). `staffUserId` est l'id de la
 * FICHE, reçu de la porte.
 */
export class AbandonSubstitutionDraftCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
  ) {}
}
