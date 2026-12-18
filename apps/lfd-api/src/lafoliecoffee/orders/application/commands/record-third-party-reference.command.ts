/**
 * **« Noter la référence de l'application »** — l'équipe complète, une fois,
 * la référence qu'une application tierce donne à une commande réglée chez
 * elle, quand elle manquait à la passation
 * (`plan-modes-de-reglement-particulier.md`, § 2).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class RecordThirdPartyReferenceCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    readonly orderReference: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
  ) {}
}
