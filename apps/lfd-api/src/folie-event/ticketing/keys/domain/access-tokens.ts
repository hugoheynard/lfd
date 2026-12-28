/**
 * **Ce qu'un lien d'accès ouvre** : les billets d'une inscription, d'une
 * commande payée, un billet offert (`plan-e2.md`, § 5.2 et § 6), ou un billet
 * donné par quelqu'un (`plan-e6.md`, § 5). Chacun
 * reçoit ses billets par e-mail, avec le lien de ce qui est à lui, et rien
 * d'autre.
 */
export type TicketHolderKind = "registration" | "purchase" | "offer" | "transfer";

/** Le détenteur de billets qu'un jeton désigne : son genre, son identifiant. */
export interface TicketHolder {
  readonly kind: TicketHolderKind;
  readonly id: string;
}

/**
 * **Le lien d'accès à ses billets** (`plan-e2.md`, § 5.2) :
 * `<détenteur>.<HMAC-SHA256 du détenteur>`, sous une clé secrète. Rien n'est
 * gardé en base : le jeton se recalcule pour chaque e-mail et se vérifie en
 * temps constant. Il ne se régénère pas : en redemander un ne casse pas ceux
 * déjà envoyés. Le genre est signé avec l'identifiant : un jeton de commande
 * ne s'ouvre pas comme une inscription.
 */
export abstract class AccessTokens {
  /** @throws {TicketingKeysMissingError} la clé n'est pas posée. */
  abstract assertReady(): void;

  /** @throws {TicketingKeysMissingError} la clé n'est pas posée. */
  abstract issue(holder: TicketHolder): string;

  /**
   * Le détenteur qu'ouvre ce jeton ; `null` pour un jeton faux, mal formé ou
   * signé d'une autre clé — sans dire lequel.
   *
   * @throws {TicketingKeysMissingError} la clé n'est pas posée.
   */
  abstract open(token: string): TicketHolder | null;
}
