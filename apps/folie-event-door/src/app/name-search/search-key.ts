import { normalizeSearchText, searchBy } from '@lfd/contracts/text-search';
import type { FolieEventDoorTicketView } from '@lfd/folie-event-contracts';

/**
 * Les billets qui répondent à la saisie : le code ENTIER, sinon un nom
 * (l'acheteur ou l'invité), par le moteur commun. Un bout de code ne trouve
 * rien : il désignerait le billet d'un autre.
 */
export function searchTickets(
  tickets: readonly FolieEventDoorTicketView[],
  text: string,
): readonly FolieEventDoorTicketView[] {
  const wanted = normalizeSearchText(text);
  const byCode = tickets.filter(({ code }) => normalizeSearchText(code) === wanted);
  return byCode.length > 0
    ? byCode
    : searchBy(tickets, text, ({ holderName, attendeeName }) => [holderName, attendeeName]);
}
