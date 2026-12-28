import type { KeyObject } from "node:crypto";

/**
 * Le matériel du QR, tel que les adaptateurs le lisent : la clé qui signe à cet
 * instant, et les publiques par `kid`.
 */
export abstract class TicketQrKeys {
  /** @throws {TicketingKeysMissingError} aucune clé ne peut signer. */
  abstract signingQrKey(): { readonly kid: string; readonly privateKey: KeyObject };

  /**
   * Celles que la porte reçoit : jamais une clé retirée.
   *
   * @throws {TicketingKeysMissingError} aucune clé chargée.
   */
  abstract verifyingQrKeys(): ReadonlyMap<string, KeyObject>;

  /** @throws {TicketingKeysMissingError} rien n'est chargé. */
  abstract withdrawnQrKids(): readonly string[];

  /**
   * Celles qui jugent un passage déposé, retirées comprises ; un `kid` inconnu
   * parmi ceux donnés fait d'abord relire la base.
   *
   * @throws {TicketingKeysMissingError} aucune clé chargée.
   */
  abstract depositQrKeys(kids: readonly string[]): Promise<ReadonlyMap<string, KeyObject>>;
}

/** Le matériel des trois sortes de liens : le secret qui signe, et ceux qui ouvrent. */
export abstract class AccessLinkKeys {
  /** @throws {TicketingKeysMissingError} aucune clé ne peut signer. */
  abstract signingLinkKey(): Buffer;

  /**
   * Les liens ne portent pas le numéro de leur clé : on essaie chacune.
   *
   * @throws {TicketingKeysMissingError} aucune clé ne s'ouvre.
   */
  abstract openingLinkKeys(): readonly Buffer[];
}
