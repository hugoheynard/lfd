import type {
  FolieEventTicketingKeyRingView,
  FolieEventTicketingKeyView,
} from '@lfd/backoffice-contracts';

/** Les dates sont des sujets : aucun écran ne les compare à l'horloge, l'état vient de l'API. */
export function ticketingKey(
  change: Partial<FolieEventTicketingKeyView> = {},
): FolieEventTicketingKeyView {
  return {
    id: '01JGABCDEFGHJKMNPQRSTVWXYZ',
    state: 'signing',
    signsFrom: '2030-01-02T09:00:00.000Z',
    createdAt: '2030-01-02T09:00:00.000Z',
    createdBy: { by: 'server' },
    withdrawn: null,
    ...change,
  };
}

export function ticketingRing(
  change: Partial<FolieEventTicketingKeyRingView> = {},
): FolieEventTicketingKeyRingView {
  return { purpose: 'ticket_qr', canSign: true, keys: [ticketingKey()], ...change };
}
