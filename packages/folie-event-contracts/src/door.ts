import type { FolieEventPublicText } from "./public-event.js";

/**
 * **Le téléphone de la porte**, sous `/folie-event/door`
 * (`documentation/folie-event/plan-scan.md`). Aucune de ces formes ne porte
 * d'e-mail. Les instants sont en ISO.
 */

/** L'en-tête du jeton d'appareil : jamais dans l'adresse, donc jamais dans un journal. */
export const FOLIE_EVENT_DOOR_HEADER = "x-folie-event-door-token";

/** Le seul code d'erreur qui éteint un téléphone : un 403 sans lui vient d'ailleurs. */
export const FOLIE_EVENT_DOOR_REFUSED = "folie_event.door.access_refused";

/** La séance est finie : le téléphone dépose encore, il ne lit plus rien. */
export const FOLIE_EVENT_DOOR_SCAN_OVER = "folie_event.door.scan_over";

/** Ouvrir l'accès : le code lu dans le QR du responsable. */
export interface FolieEventOpenDoorPayload {
  readonly code: string;
}

/** L'accès ouvert : son jeton, montré une seule fois, et la fenêtre où il sert. */
export interface FolieEventDoorOpenedView {
  /** `<accessId>.<secret>`, à poser dans {@link FOLIE_EVENT_DOOR_HEADER}. */
  readonly token: string;
  readonly label: string;
  readonly scanUntil: string;
  readonly depositUntil: string;
}

/** Ce qu'un jeton ouvre à cet instant. */
export interface FolieEventDoorPassView {
  readonly label: string;
  readonly canScan: boolean;
  readonly canDeposit: boolean;
  readonly scanUntil: string;
  readonly depositUntil: string;
}

/** Un billet sur le téléphone : de quoi reconnaître, jamais de quoi écrire à quelqu'un. */
export interface FolieEventDoorTicketView {
  readonly id: string;
  readonly code: string;
  readonly ticketTypeId: string;
  readonly state: "valid" | "used" | "cancelled";
  /** Annulé parce que donné : son nouveau porteur a un autre QR. */
  readonly given: boolean;
  /** Annulé parce que revendu à un autre client. */
  readonly resold: boolean;
  readonly holderName: string;
  /** Qui vient avec ce billet ; `null` : non attribué, il est « invité de » `holderName`. */
  readonly attendeeName: string | null;
  /** L'heure du serveur à sa première entrée ; `null` s'il n'est pas entré. */
  readonly firstEntryAt: string | null;
  /** L'heure de cette entrée selon la porte : celle à montrer, même déposée plus tard. */
  readonly firstEntryDeviceAt: string | null;
  /** L'accès de porte qui l'a fait entrer ; son nom se lit dans `doors`. */
  readonly firstEntryAccessId: string | null;
}

/** Une table et une place, par leurs numéros ; ni nom, ni allergie, ni célébration. */
export interface FolieEventDoorSeatView {
  readonly tableNumber: number;
  readonly seatNumber: number;
}

/** Où envoyer chaque billet placé ; vide : pas de plan de table. */
export interface FolieEventDoorTablesView {
  readonly seats: readonly (FolieEventDoorSeatView & { readonly ticketId: string })[];
}

/** Un billet trouvé par une recherche en ligne ; `seat` : `null` s'il n'est pas placé. */
export interface FolieEventDoorFoundTicketView extends FolieEventDoorTicketView {
  readonly seat: FolieEventDoorSeatView | null;
}

/** Un tarif, sous le nom que ses billets copient. */
export interface FolieEventDoorTicketTypeView {
  readonly id: string;
  readonly name: FolieEventPublicText;
}

/**
 * Le curseur en chaîne décimale : un nombre JavaScript perdrait sa précision
 * au-delà de 2⁵³.
 */
export type FolieEventDoorCursor = string;

/** Le compteur : `present` jamais sous zéro, `negative` dit qu'il l'aurait été. */
export interface FolieEventDoorPresenceView {
  readonly ticketEntries: number;
  readonly walkIns: number;
  readonly exits: number;
  readonly present: number;
  readonly negative: boolean;
  /** Plus de présents que le maximum du lieu : signalé, jamais refusé. */
  readonly overMaximum: boolean;
}

/** Une entrée avec billet, une entrée sans billet, une sortie. Des valeurs écrites. */
export type FolieEventDoorSentKind = "ticket_entry" | "walk_in" | "exit";

/** Le classement d'un passage ; seuls `admitted`, `walk_in` et `exit` ne se signalent pas. */
export type FolieEventDoorSentOutcome =
  "admitted" | "duplicate" | "cancelled" | "foreign" | "unknown" | "walk_in" | "exit";

/** Un passage d'une porte de la séance, tel que les autres l'apprennent ; sans nom. */
export interface FolieEventDoorPassageView {
  readonly accessId: string;
  readonly clientId: string;
  readonly kind: FolieEventDoorSentKind;
  readonly ticketId: string | null;
  readonly outcome: FolieEventDoorSentOutcome;
  /** L'heure dite par le téléphone. */
  readonly deviceAt: string;
  readonly afterService: boolean;
}

/** La séance chargée sur le téléphone : ses billets, son compteur et son curseur, au même instant. */
export interface FolieEventDoorSessionView {
  readonly session: {
    readonly id: string;
    readonly title: FolieEventPublicText;
    readonly doorsAt: string;
    readonly startsAt: string;
    readonly endsAt: string;
    /** Le maximum de présents du lieu ; `null` : sans lieu. */
    readonly maxAttendance: number | null;
  };
  /** Les portes de la séance, pour dire « déjà entré, Porte B ». */
  readonly doors: readonly { readonly id: string; readonly label: string }[];
  readonly ticketTypes: readonly FolieEventDoorTicketTypeView[];
  readonly tickets: readonly FolieEventDoorTicketView[];
  /** Les clés publiques qui vérifient les QR, par `kid` ; DER SPKI en base64. */
  readonly verificationKeys: readonly { readonly kid: string; readonly spki: string }[];
  /** Les clés retirées : un QR qu'elles ont signé n'est plus accepté, le billet se renvoie. */
  readonly withdrawnKids: readonly string[];
  readonly presence: FolieEventDoorPresenceView;
  readonly cursor: FolieEventDoorCursor;
}

/** Les clés des billets, à garder sur le téléphone à la place des précédentes. */
export interface FolieEventDoorKeysView {
  /** Les clés publiques qui vérifient les QR, par `kid` ; DER SPKI en base64. */
  readonly verificationKeys: readonly { readonly kid: string; readonly spki: string }[];
  /** Les clés retirées : un QR qu'elles ont signé n'est plus accepté, le billet se renvoie. */
  readonly withdrawnKids: readonly string[];
}

/** Ce qui a changé depuis un curseur. */
export interface FolieEventDoorChangesView {
  /** Toutes, à chaque lecture ; `null` : le serveur ne peut pas les dire, le téléphone garde les siennes. */
  readonly keys: FolieEventDoorKeysView | null;
  readonly ticketTypes: readonly FolieEventDoorTicketTypeView[];
  readonly tickets: readonly FolieEventDoorTicketView[];
  readonly passages: readonly FolieEventDoorPassageView[];
  readonly cursor: FolieEventDoorCursor;
  /** `false` : la page est pleine, redemander depuis `cursor`. */
  readonly complete: boolean;
}

/** Un passage qui a eu lieu. Le billet se désigne par son QR, ou par son identifiant s'il a été cherché. */
export type FolieEventDoorSentPassage =
  | {
      readonly clientId: string;
      readonly deviceAt: string;
      readonly kind: "ticket_entry";
      readonly qr: string;
    }
  | {
      readonly clientId: string;
      readonly deviceAt: string;
      readonly kind: "ticket_entry";
      readonly ticketId: string;
    }
  | { readonly clientId: string; readonly deviceAt: string; readonly kind: "walk_in" | "exit" };

/** Un envoi : 500 passages au plus, et le curseur du téléphone. */
export interface FolieEventDoorPassagesPayload {
  readonly since: FolieEventDoorCursor;
  readonly passages: readonly FolieEventDoorSentPassage[];
}

/** Le classement d'un passage envoyé. */
export interface FolieEventDoorPassageResult {
  readonly clientId: string;
  readonly outcome: FolieEventDoorSentOutcome;
  readonly afterService: boolean;
}

/** Ce que la porte rend d'un envoi : chaque classement, et ce qui a changé depuis le curseur. */
export interface FolieEventDoorPassagesView {
  readonly results: readonly FolieEventDoorPassageResult[];
  readonly changes: FolieEventDoorChangesView;
}
