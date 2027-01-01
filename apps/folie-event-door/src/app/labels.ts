import type { FolieEventDoorTicketView } from '@lfd/folie-event-contracts';

/** Qui tient ce billet : la personne attribuée, sinon l'acheteur. */
export function guestOf({ attendeeName, holderName }: FolieEventDoorTicketView): string {
  return attendeeName ?? holderName;
}

/** Qui a pris ce billet pour quelqu'un d'autre ; `null` : la personne l'a pris elle-même. */
export function hostOf({ attendeeName, holderName }: FolieEventDoorTicketView): string | null {
  return attendeeName === null || attendeeName === holderName ? null : holderName;
}
