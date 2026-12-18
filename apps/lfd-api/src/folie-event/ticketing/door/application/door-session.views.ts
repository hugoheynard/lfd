import type { TicketState, TicketText } from "../../tickets/domain/ticket.js";
import type { DoorTicket, DoorTicketType } from "../domain/door-roster.js";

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
  readonly holderName: string;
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
  readonly cursor: FolieEventDoorCursor;
}

/** Ce qui a changé depuis un curseur (`GET /folie-event/door/changes`). */
export interface FolieEventDoorChangesView {
  readonly ticketTypes: readonly FolieEventDoorTicketTypeView[];
  readonly tickets: readonly FolieEventDoorTicketView[];
  readonly cursor: FolieEventDoorCursor;
  /** `false` : la page est pleine, redemander depuis `cursor`. */
  readonly complete: boolean;
}

/** Le billet, sans le nom du tarif : le tarif se lit dans `ticketTypes`. */
export function doorTicketView(ticket: DoorTicket): FolieEventDoorTicketView {
  const { id, code, ticketTypeId, state, holderName } = ticket;
  return { id, code, ticketTypeId, state, holderName };
}

/** Un tarif tel que le téléphone l'affiche. */
export function doorTicketTypeView({ id, name }: DoorTicketType): FolieEventDoorTicketTypeView {
  return { id, name };
}
