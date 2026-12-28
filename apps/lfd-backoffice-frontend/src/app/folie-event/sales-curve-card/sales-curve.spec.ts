import { describe, expect, it } from 'vitest';

import { curveDays, daySentence } from './sales-curve';

const VIEW = {
  ticketTypes: [
    {
      id: 'a',
      name: 'Entrée',
      days: [
        { day: '2030-03-30', count: 2 },
        { day: '2030-04-01', count: 1 },
      ],
    },
    { id: 'b', name: 'Table', days: [{ day: '2030-03-31', count: 4 }] },
    { id: 'c', name: 'Réduit', days: [] },
  ],
};

describe('curveDays', () => {
  it('cumule tous les tarifs, passage à l’heure d’été compris', () => {
    expect(curveDays(VIEW, '')).toEqual([
      { day: '2030-03-30', count: 2, total: 2 },
      { day: '2030-03-31', count: 4, total: 6 },
      { day: '2030-04-01', count: 1, total: 7 },
    ]);
  });

  it('un seul tarif garde l’étendue de l’événement, et ses jours sans vente', () => {
    expect(curveDays(VIEW, 'a').map(({ total }) => total)).toEqual([2, 2, 3]);
    expect(curveDays(VIEW, 'c').map(({ total }) => total)).toEqual([0, 0, 0]);
  });

  it('sans aucune vente, aucun jour', () => {
    expect(curveDays({ ticketTypes: [{ id: 'c', name: 'Réduit', days: [] }] }, '')).toEqual([]);
  });

  it('dit un jour en une phrase', () => {
    expect(daySentence({ day: '2030-04-01', count: 1, total: 1 })).toMatch(
      /1 place en tout, 1 ce jour-là$/u,
    );
  });
});
