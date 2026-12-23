/**
 * **Le lien d'une invitation** (`plan-outils-equipe.md`, § 8), sous sa propre clé
 * DÉRIVÉE : il n'ouvre ni « mes billets » ni le lien d'un convive, et aucun des
 * deux ne l'ouvre. Il désigne une invitation, jamais une personne.
 */
export abstract class OfferLinkTokens {
  /** @throws {TicketingKeysMissingError} la clé n'est pas posée. */
  abstract issue(linkId: string): string;

  /**
   * `null` pour un jeton faux ou mal formé, sans dire lequel.
   *
   * @throws {TicketingKeysMissingError} la clé n'est pas posée.
   */
  abstract open(token: string): string | null;
}
