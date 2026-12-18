/**
 * La porte d'une séance, vue par l'équipe : les téléphones de porte et le
 * compteur, sous `/folie-event/admin` (`plan-e3.md`, § 7.1). Ce que le
 * téléphone lui-même reçoit reste dans l'API : il n'est pas un écran du
 * back-office.
 */

/** Ouvrir l'accès d'un téléphone : le nom de la porte, jugé au domaine. */
export interface IssueFolieEventDoorAccessPayload {
  readonly label: string;
}

/**
 * L'accès créé, et son code d'ouverture — **montré une seule fois**, à
 * afficher en QR : le serveur n'en garde que l'empreinte.
 */
export interface FolieEventDoorAccessIssuedView {
  readonly id: string;
  readonly openingCode: string;
  readonly openingExpiresAt: string;
}

/** `pending` : pas encore ouvert ; `expired` : le code a passé, ou la séance est finie. */
export type FolieEventDoorAccessState = "pending" | "opened" | "expired" | "revoked";

/** Un accès de porte, sans code ni secret. Les instants sont en ISO. */
export interface FolieEventDoorAccessView {
  readonly id: string;
  readonly label: string;
  readonly state: FolieEventDoorAccessState;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly openingExpiresAt: string;
  readonly openedAt: string | null;
  /** Jusqu'où il scanne : la fin de la séance. */
  readonly scanUntil: string;
  /** Jusqu'où il dépose les passages déjà faits. */
  readonly depositUntil: string;
  readonly revokedAt: string | null;
}

/** Une entrée avec billet, une entrée sans billet, une sortie. Des valeurs écrites. */
export type FolieEventDoorPassageKind = "ticket_entry" | "walk_in" | "exit";

/** Le classement d'un passage ; seuls `admitted`, `walk_in` et `exit` ne se signalent pas. */
export type FolieEventDoorPassageOutcome =
  "admitted" | "duplicate" | "cancelled" | "foreign" | "unknown" | "walk_in" | "exit";

/** Le billet d'un passage signalé, quand il est de la société ; jamais d'e-mail. */
export interface FolieEventDoorFlaggedTicketView {
  readonly id: string;
  readonly code: string;
  readonly holderName: string;
}

/**
 * Un passage signalé : un double, un billet annulé, d'ailleurs ou inconnu, ou
 * un passage fait hors du service selon le téléphone.
 */
export interface FolieEventDoorFlaggedPassageView {
  readonly accessId: string;
  /** Le nom de la porte qui l'a envoyé. */
  readonly accessLabel: string;
  readonly kind: FolieEventDoorPassageKind;
  readonly outcome: FolieEventDoorPassageOutcome;
  readonly afterService: boolean;
  /** L'heure dite par le téléphone, ISO : pour l'affichage, rien ne se décide dessus. */
  readonly deviceAt: string;
  /** L'heure du serveur, ISO : celle qui ordonne. */
  readonly receivedAt: string;
  /** `null` : sans billet, ou billet qui n'est pas de la société. */
  readonly ticket: FolieEventDoorFlaggedTicketView | null;
}

/** Une page des passages signalés, le plus récemment reçu d'abord. */
export interface FolieEventDoorFlaggedPageView {
  readonly items: readonly FolieEventDoorFlaggedPassageView[];
  /** Combien sont signalés, toutes pages confondues. */
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
}

/**
 * **Le compteur de la porte d'une séance**, lu à chaque appel. `present` n'est
 * jamais sous zéro : `negative` dit qu'il l'aurait été (des sorties arrivées
 * avant les entrées d'une autre porte) ; `overMaximum` qu'il dépasse le
 * maximum du lieu — signalé, jamais refusé.
 */
export interface FolieEventDoorCounterView {
  /** Les billets entrés (`used`). */
  readonly entered: number;
  /** Les billets attendus : valides et entrés. */
  readonly expected: number;
  readonly ticketEntries: number;
  readonly walkIns: number;
  readonly exits: number;
  readonly present: number;
  /** `null` : l'événement n'a pas de lieu, rien à dépasser. */
  readonly maxAttendance: number | null;
  readonly overMaximum: boolean;
  readonly negative: boolean;
  readonly flagged: FolieEventDoorFlaggedPageView;
}
