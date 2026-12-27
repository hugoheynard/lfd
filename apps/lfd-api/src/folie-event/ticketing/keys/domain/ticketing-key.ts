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

/** Ce que fait une clé à un instant donné, tel que l'équipe le lit. */
export type TicketingKeyState =
  "signing" | "waiting" | "recognized" | "unreadable" | "incoherent" | "withdrawn";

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

/** Ce qu'un écran ou un journal montre d'un `kid` : de quoi reconnaître la clé. */
const MARK_LENGTH = 8;

export function keyMark(id: string): string {
  return id.slice(0, MARK_LENGTH);
}

/** Une clé qui vient d'être fabriquée, son secret déjà scellé. */
export interface MadeTicketingKey {
  readonly id: string;
  readonly secretSealed: string;
  /** La clé publique du QR (SPKI, base64) ; `null` pour les liens. */
  readonly publicSpki: string | null;
}
