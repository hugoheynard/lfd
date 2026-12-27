/** Ce qu'une clé signe : le QR d'un billet, ou les liens envoyés par e-mail. */
export type TicketingKeyPurpose = "ticket_qr" | "access_link";

export const TICKETING_KEY_PURPOSES: readonly TicketingKeyPurpose[] = ["ticket_qr", "access_link"];

/**
 * Ce que le coffre a dit de la clé en l'ouvrant (`plan-cles-des-billets.md`, § 3) :
 *
 * - `readable` : son secret s'ouvre et va avec sa ligne ;
 * - `unreadable` : le coffre ne l'ouvre pas ; sa partie publique vérifie encore ;
 * - `incoherent` : son contenu n'est pas celui de sa ligne ; elle ne sert à rien.
 */
export type TicketingKeyCondition = "readable" | "unreadable" | "incoherent";

/** Une clé telle que l'anneau la juge : jamais son secret, ouvert ou scellé. */
export interface TicketingKey {
  /** Le `kid` du QR. */
  readonly id: string;
  readonly condition: TicketingKeyCondition;
  readonly signsFrom: Date;
  readonly createdAt: Date;
  /** `null` : créée par le serveur. */
  readonly createdBy: string | null;
  readonly withdrawal: TicketingKeyWithdrawal | null;
}

export interface TicketingKeyWithdrawal {
  readonly at: Date;
  readonly by: string;
}

/** Une clé qui vient d'être fabriquée, son secret déjà scellé. */
export interface MadeTicketingKey {
  readonly id: string;
  readonly secretSealed: string;
  /** La clé publique du QR (SPKI, base64) ; `null` pour les liens. */
  readonly publicSpki: string | null;
}
