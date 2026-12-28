import { describe, expect, it } from 'vitest';

import { ticket } from './__tests__/door-fixture';
import { type Designated, judge, worthRefreshing } from './judge';
import type { KeptPassage } from './kept';
import type { SignatureCheck } from './ticket-verifier';

const DOORS = [{ id: 'door-b', label: 'Porte B' }];
const AT = '2026-03-20T22:12:00.000Z';
const qr = (ticketId: string, signature: SignatureCheck = 'genuine'): Designated => ({
  by: 'qr',
  qr: `k1.${ticketId}.sig`,
  ticketId,
  signature,
});
const passage: KeptPassage = {
  clientId: 'p1',
  kind: 'ticket_entry',
  deviceAt: AT,
  qr: null,
  ticketId: 'mine',
  forced: false,
  outcome: null,
  seen: false,
  setAside: false,
};
const LIST = [
  ticket('ok'),
  ticket('mine'),
  ticket('used', {
    state: 'used',
    firstEntryAt: '2026-03-21T00:30:00.000Z',
    firstEntryDeviceAt: AT,
    firstEntryAccessId: 'door-b',
  }),
  ticket('newdoor', { state: 'used', firstEntryAt: AT, firstEntryAccessId: 'door-z' }),
  ticket('cancelled', { state: 'cancelled' }),
  ticket('given', { state: 'cancelled', given: true }),
  ticket('resold', { state: 'cancelled', resold: true }),
];
const see = (designated: Designated) =>
  judge(designated, {
    session: { doors: DOORS },
    tickets: new Map(LIST.map((row) => [row.id, row])),
    entriesHere: new Map([['mine', passage]]),
  });

describe('judge', () => {
  it.each([
    ['ok', 'enter'],
    ['cancelled', 'cancelled'],
    ['given', 'given'],
    ['resold', 'resold'],
    ['nowhere', 'not_listed'],
    ['used', 'already_in'],
  ])('un QR signé de « %s » : %s', (id, kind) => {
    expect(see(qr(id)).kind).toBe(kind);
    expect(see({ by: 'search', ticketId: id }).kind).toBe(kind);
  });

  it('un passage fait ici l’emporte sur la liste, qui dit encore « valide »', () => {
    expect(see(qr('mine'))).toMatchObject({
      kind: 'already_in',
      earlier: { at: AT, here: true, door: null },
    });
  });

  it('dit l’heure de la porte, pas celle de la réception, et le nom de la porte', () => {
    expect(see(qr('used')).earlier).toEqual({ at: AT, here: false, door: 'Porte B' });
    expect(see(qr('newdoor')).earlier).toEqual({ at: AT, here: false, door: null });
  });

  it('un faux ne dit rien du billet qu’il imite, même valide dans la liste', () => {
    expect(see(qr('ok', 'forged'))).toMatchObject({ kind: 'forged', ticket: null });
  });

  it('une clé retirée : le billet se renvoie, sans dire à qui il est', () => {
    expect(see(qr('ok', 'withdrawn'))).toMatchObject({ kind: 'withdrawn', ticket: null });
    // La recherche par le nom, elle, fait toujours entrer.
    expect(see({ by: 'search', ticketId: 'ok' }).kind).toBe('enter');
  });

  it('une signature qu’on ne peut pas contrôler n’entre jamais au vert', () => {
    expect(see(qr('ok', 'unsupported')).kind).toBe('unverifiable');
    expect(see(qr('ok', 'unknown_key')).kind).toBe('unverifiable');
  });

  it('ne rafraîchit que ce qu’un rafraîchissement peut changer', () => {
    expect(worthRefreshing(see(qr('nowhere')))).toBe('changes');
    expect(worthRefreshing(see(qr('ok', 'unknown_key')))).toBe('full');
    expect(worthRefreshing(see(qr('ok', 'unsupported')))).toBeNull();
    expect(worthRefreshing(see(qr('ok', 'withdrawn')))).toBeNull();
    expect(worthRefreshing(see(qr('cancelled')))).toBeNull();
    expect(worthRefreshing(see({ by: 'other_code' }))).toBeNull();
  });
});
