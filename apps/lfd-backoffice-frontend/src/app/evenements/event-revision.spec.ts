import type { EventDetailView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { identityOf, revisionOf, type EventIdentity } from './event-revision';

const RECORDED: EventIdentity = {
  name: 'Réveillon',
  date: '2026-12-31',
  endDate: '2026-12-31',
  kind: 'customer',
  organizerId: 'lfc',
};

describe('revisionOf', () => {
  it('n’envoie que ce qui a bougé', () => {
    expect(revisionOf(RECORDED, RECORDED)).toBeNull();
    expect(revisionOf(RECORDED, { ...RECORDED, organizerId: 'cuisine' })).toEqual({
      organizerId: 'cuisine',
    });
    expect(revisionOf(RECORDED, { ...RECORDED, name: ' Gala ' })).toEqual({ name: 'Gala' });
  });

  it('retire l’organisateur en envoyant `null`', () => {
    expect(revisionOf(RECORDED, { ...RECORDED, organizerId: null })).toEqual({ organizerId: null });
  });

  it('ne part pas sans nom, ni avec des jours à l’envers', () => {
    expect(revisionOf(RECORDED, { ...RECORDED, name: ' ', organizerId: null })).toBeNull();
    expect(revisionOf(RECORDED, { ...RECORDED, endDate: '2026-12-30' })).toBeNull();
  });

  it('un serveur d’avant, sans dernier jour ni organisateur, se lit sans planter', () => {
    const older = { id: 'e', name: 'Gala', date: '2026-12-31' } as EventDetailView;
    expect(identityOf(older)).toEqual({
      name: 'Gala',
      date: '2026-12-31',
      endDate: '2026-12-31',
      kind: null,
      organizerId: null,
    });
  });
});
