import { describe, expect, it } from 'vitest';

import { originLinkOf } from './event-origin';

const NOW = Date.parse('2027-01-05T10:00:00Z');
const origin = (change = {}) => ({
  recurringEventId: 'rec_1',
  day: '2027-01-10',
  handEdited: false,
  ...change,
});

describe('le lien d’une date à son événement récurrent', () => {
  it('un événement isolé n’en a pas', () => {
    expect(originLinkOf({ origin: null, status: 'draft' }, NOW)).toBeNull();
  });

  it('suit : un brouillon à venir que personne n’a modifié', () => {
    expect(originLinkOf({ origin: origin(), status: 'draft' }, NOW)?.follows).toBe(true);
  });

  it('détachée : modifiée, son jour arrivé, ou sortie du brouillon — et elle dit pourquoi', () => {
    const why = (status: 'draft' | 'published' | 'paused' | 'cancelled', change = {}) => {
      const link = originLinkOf({ origin: origin(change), status }, NOW);
      expect(link?.follows).toBe(false);
      return link?.why;
    };
    expect(why('draft', { handEdited: true })).toContain('à la main');
    expect(why('draft', { day: '2027-01-05' })).toContain('jour');
    expect(why('published')).toContain('publiée');
    expect(why('paused')).toContain('suspendue');
    expect(why('cancelled')).toContain('annulée');
  });
});
