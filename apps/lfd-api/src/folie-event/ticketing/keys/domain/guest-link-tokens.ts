/** Ce qu'un lien de convive ouvre : un billet, tant que son numéro de lien n'a pas avancé. */
export interface GuestLink {
  readonly ticketId: string;
  readonly rev: number;
}

/**
 * **Le lien d'un convive** (`plan-de-table.md`, § 10 et § 11), à lui seul. Il signe
 * son billet ET le numéro de lien : en refaire un tue le précédent, ce que
 * `AccessTokens` ne sait pas faire. Signé sous une clé DÉRIVÉE : un lien d'accès
 * ne s'ouvre pas comme un lien de convive, ni l'inverse.
 */
export abstract class GuestLinkTokens {
  /** @throws {TicketingKeysMissingError} la clé n'est pas posée. */
  abstract issue(link: GuestLink): string;

  /**
   * `null` pour un jeton faux ou mal formé, sans dire lequel. Que le numéro soit
   * encore le bon se vérifie sur le billet.
   *
   * @throws {TicketingKeysMissingError} la clé n'est pas posée.
   */
  abstract open(token: string): GuestLink | null;
}
