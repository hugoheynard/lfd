import type { TicketState, TicketText } from "../../tickets/domain/ticket.js";
import type { DoorPassage, PresenceDelta } from "./door-passage.js";

/**
 * Le mur de la porte : la société et la séance **lues sur l'accès**, jamais
 * reçues du téléphone (`plan-e3.md`, § 7.2).
 */
export interface DoorScope {
  readonly legalEntityId: string;
  readonly sessionId: string;
}

/**
 * Un billet tel que le téléphone le garde (`plan-e3.md`, § 3, question 1) :
 * le nom de qui le tient, **jamais son e-mail**.
 */
export interface DoorTicket {
  readonly id: string;
  readonly code: string;
  readonly ticketTypeId: string;
  /** Le nom du tarif, tel que le billet le copie à son émission. */
  readonly ticketTypeName: TicketText;
  readonly state: TicketState;
  /** Annulé parce que donné à quelqu'un : la porte le dit, au lieu de « annulé ». */
  readonly given: boolean;
  /** Annulé parce que revendu : la porte le dit, son nouveau porteur a un autre QR. */
  readonly resold: boolean;
  /** L'acheteur, l'inscrit, l'invité, ou qui a reçu le billet. */
  readonly holderName: string;
  /** Qui vient avec ce billet ; `null` : non attribué. */
  readonly attendeeName: string | null;
  /** L'heure du serveur à sa première entrée ; `null` s'il n'est pas entré. */
  readonly firstEntryAt: Date | null;
  /**
   * L'heure dite par le téléphone qui l'a fait entrer : un passage déposé après
   * une coupure est reçu bien plus tard, et c'est celle-ci que la porte montre.
   */
  readonly firstEntryDeviceAt: Date | null;
  /** L'accès de porte qui l'a fait entrer ; `null` s'il n'est pas entré. */
  readonly firstEntryAccessId: string | null;
}

/**
 * Le numéro du dernier changement d'une séance que le téléphone connaît
 * (`plan-e3.md`, § 6.4). Un entier qui ne fait que croître ; `0n` : rien n'a
 * encore changé.
 */
export type DoorCursor = bigint;

/** Des billets, et le curseur lu **dans le même instantané**. */
interface DoorTicketsRead {
  readonly tickets: readonly DoorTicket[];
  readonly cursor: DoorCursor;
}

/**
 * La liste d'une séance et son compteur, au même instant que le curseur : le
 * téléphone ajoute au compteur les passages de numéro supérieur, et un passage
 * écrit entre deux lectures compterait deux fois, ou pas du tout.
 */
export interface DoorRoster extends DoorTicketsRead {
  readonly presence: PresenceDelta;
}

/** Un passage d'une porte de la séance, tel que les autres portes l'apprennent. */
export type DoorPassageChange = Omit<DoorPassage, "legalEntityId" | "sessionId" | "receivedAt">;

/**
 * Le passage tel que les portes l'apprennent. Un billet classé `foreign` ou
 * `unknown` n'y est pas nommé : son identifiant vient du téléphone ou d'un QR
 * d'une autre société, et le rendre dirait qu'il existe ailleurs. Aucune
 * porte n'en a besoin — celle qui l'a envoyé reçoit son classement.
 */
export function doorPassageChange(passage: DoorPassage): DoorPassageChange {
  const { accessId, clientId, kind, ticketId, outcome, deviceAt, afterService } = passage;
  const hidden = outcome === "foreign" || outcome === "unknown";
  return {
    accessId,
    clientId,
    kind,
    ticketId: hidden ? null : ticketId,
    outcome,
    deviceAt,
    afterService,
  };
}

/**
 * Une page de changements : billets et passages, par ordre de numéro.
 * `complete` : la page dit tout jusqu'au curseur courant ; sinon le
 * téléphone redemande depuis `cursor`.
 */
export interface DoorChanges extends DoorTicketsRead {
  readonly passages: readonly DoorPassageChange[];
  readonly complete: boolean;
}

/** Un tarif de la séance, tel que ses billets le copient. */
export interface DoorTicketType {
  readonly id: string;
  readonly name: TicketText;
}

/** Les tarifs que portent ces billets, un par identifiant, dans l'ordre où ils paraissent. */
export function ticketTypesOf(tickets: readonly DoorTicket[]): readonly DoorTicketType[] {
  const seen = new Map<string, DoorTicketType>();
  for (const { ticketTypeId, ticketTypeName } of tickets) {
    if (!seen.has(ticketTypeId)) {
      seen.set(ticketTypeId, { id: ticketTypeId, name: ticketTypeName });
    }
  }
  return [...seen.values()];
}
