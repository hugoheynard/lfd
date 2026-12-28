/**
 * **La clé publique du compte qui encaisse un sujet** — une requête
 * du canal (plan M2, §4.2), pour l'écran des mandats SEPA qui l'affiche : une
 * clé de carte sur cet écran parce que l'écran l'affiche, pas parce que le
 * bloc encaisse le prélèvement. Rend la clé (`pk_…`), publique par
 * construction.
 *
 * Sans `subjectId`, le compte par défaut du type. Avec, le compte de la
 * dernière ligne de paiement du sujet (une commande Folie Event, qui a nommé
 * le sien), et le défaut du type s'il n'en a encore aucune.
 *
 * @throws {NoCardAccountForSubjectTypeError} aucun compte pour ce type.
 * @throws {CardAccountUnavailableError} compte non configuré.
 */
export class GetCardPublishableKeyQuery {
  constructor(
    readonly subjectType: string,
    readonly subjectId?: string,
  ) {}
}
