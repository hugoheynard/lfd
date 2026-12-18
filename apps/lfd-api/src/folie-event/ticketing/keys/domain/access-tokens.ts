/**
 * **Le lien d'accès à ses billets** (`plan-e2.md`, § 5.2) :
 * `<identifiant de l'inscription>.<HMAC-SHA256 de cet identifiant>`, sous une
 * clé secrète. Rien n'est gardé en base : le jeton se recalcule pour chaque
 * e-mail et se vérifie en temps constant. Il ne se régénère pas : en
 * redemander un ne casse pas ceux déjà envoyés.
 */
export abstract class AccessTokens {
  /** @throws {TicketingKeysMissingError} la clé n'est pas posée. */
  abstract assertReady(): void;

  /** @throws {TicketingKeysMissingError} la clé n'est pas posée. */
  abstract issue(registrationId: string): string;

  /**
   * L'inscription qu'ouvre ce jeton ; `null` pour un jeton faux, mal formé ou
   * signé d'une autre clé — sans dire lequel.
   *
   * @throws {TicketingKeysMissingError} la clé n'est pas posée.
   */
  abstract open(token: string): string | null;
}
