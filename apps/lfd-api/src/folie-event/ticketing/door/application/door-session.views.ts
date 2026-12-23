import type { TicketState, TicketText } from "../../tickets/domain/ticket.js";
import type { DoorPassageResult } from "./record-door-passages.js";
import type { DoorPassageKind, DoorPassageOutcome } from "../domain/door-passage.js";
import type { DoorPresence } from "../domain/door-presence.js";
import type { DoorPassageChange, DoorTicket, DoorTicketType } from "../domain/door-roster.js";

/*
 * Ces formes vivent dans l'API tant qu'aucun écran ne les lit
 * (`contracts-audiences`) : l'application de scan (FE4) les emportera dans
 * les contrats du téléphone. Aucune ne porte d'e-mail (`plan-e3.md`, § 7.2).
 */

/** Un billet sur le téléphone : de quoi reconnaître, jamais de quoi écrire à quelqu'un. */
export interface FolieEventDoorTicketView {
  readonly id: string;
  readonly code: string;
  readonly ticketTypeId: string;
  readonly state: TicketState;
  /** Annulé parce que donné : « cédé », et son nouveau porteur a un autre QR. */
  readonly given: boolean;
  /** Annulé parce que revendu à un autre client. */
  readonly resold: boolean;
  readonly holderName: string;
  /** Qui vient avec ce billet ; `null` : non attribué, il est « invité de » `holderName`. */
  readonly attendeeName: string | null;
  /** L'heure du serveur à sa première entrée, ISO ; `null` s'il n'est pas entré. */
  readonly firstEntryAt: string | null;
}

/** Une table et une place, par leurs numéros ; ni nom, ni allergie, ni célébration. */
export interface FolieEventDoorSeatView {
  readonly tableNumber: number;
  readonly seatNumber: number;
}

/** Où envoyer chaque billet placé (`GET /folie-event/door/tables`) ; vide : pas de plan de table. */
export interface FolieEventDoorTablesView {
  readonly seats: readonly (FolieEventDoorSeatView & { readonly ticketId: string })[];
}

/** Un billet trouvé en ligne, avec sa place. */
export interface FolieEventDoorFoundTicketView extends FolieEventDoorTicketView {
  /** `null` : pas de plan de table, ou pas encore placé. */
  readonly seat: FolieEventDoorSeatView | null;
}

/** Un tarif, par son nom tel que les billets le copient. */
export interface FolieEventDoorTicketTypeView {
  readonly id: string;
  readonly name: TicketText;
}

/**
 * Le curseur en chaîne décimale : un `bigint` ne passe pas en JSON, et un
 * nombre JavaScript perdrait sa précision au-delà de 2⁵³.
 */
export type FolieEventDoorCursor = string;

/**
 * Le compteur de la séance : `present` jamais sous zéro, `negative` dit qu'il
 * l'aurait été, `overMaximum` qu'il dépasse le maximum du lieu (§ 6.5).
 */
export type FolieEventDoorPresenceView = DoorPresence;

/** Un passage d'une porte de la séance, tel que les autres l'apprennent ; sans nom. */
export interface FolieEventDoorPassageView {
  readonly accessId: string;
  readonly clientId: string;
  readonly kind: DoorPassageKind;
  readonly ticketId: string | null;
  readonly outcome: DoorPassageOutcome;
  /** L'heure dite par le téléphone, ISO. */
  readonly deviceAt: string;
  readonly afterService: boolean;
}

/** La séance chargée sur le téléphone (`GET /folie-event/door/session`). */
export interface FolieEventDoorSessionView {
  readonly session: {
    readonly id: string;
    readonly title: TicketText;
    readonly doorsAt: string;
    readonly startsAt: string;
    readonly endsAt: string;
    /** Le maximum de présents du lieu ; `null` : sans lieu. */
    readonly maxAttendance: number | null;
  };
  readonly ticketTypes: readonly FolieEventDoorTicketTypeView[];
  readonly tickets: readonly FolieEventDoorTicketView[];
  /** Les clés publiques qui vérifient les QR, par `kid` ; DER SPKI en base64. */
  readonly verificationKeys: readonly { readonly kid: string; readonly spki: string }[];
  readonly presence: FolieEventDoorPresenceView;
  readonly cursor: FolieEventDoorCursor;
}

/** Ce qui a changé depuis un curseur (`GET /folie-event/door/changes`). */
export interface FolieEventDoorChangesView {
  readonly ticketTypes: readonly FolieEventDoorTicketTypeView[];
  readonly tickets: readonly FolieEventDoorTicketView[];
  readonly passages: readonly FolieEventDoorPassageView[];
  readonly cursor: FolieEventDoorCursor;
  /** `false` : la page est pleine, redemander depuis `cursor`. */
  readonly complete: boolean;
}

/** Ce que la porte rend d'un lot (`POST /folie-event/door/passages`) : le classement de chacun, et ce qui a changé depuis le curseur envoyé. */
export interface FolieEventDoorPassagesView {
  readonly results: readonly DoorPassageResult[];
  readonly changes: FolieEventDoorChangesView;
}

/** Le billet, sans le nom du tarif : le tarif se lit dans `ticketTypes`. */
export function doorTicketView(ticket: DoorTicket): FolieEventDoorTicketView {
  const { id, code, ticketTypeId, state, given, resold, holderName, attendeeName, firstEntryAt } =
    ticket;
  return {
    id,
    code,
    ticketTypeId,
    state,
    given,
    resold,
    holderName,
    attendeeName,
    firstEntryAt: firstEntryAt?.toISOString() ?? null,
  };
}

/** Un passage tel qu'une autre porte l'apprend. */
export function doorPassageView(passage: DoorPassageChange): FolieEventDoorPassageView {
  return { ...passage, deviceAt: passage.deviceAt.toISOString() };
}

/** Un tarif tel que le téléphone l'affiche. */
export function doorTicketTypeView({ id, name }: DoorTicketType): FolieEventDoorTicketTypeView {
  return { id, name };
}
