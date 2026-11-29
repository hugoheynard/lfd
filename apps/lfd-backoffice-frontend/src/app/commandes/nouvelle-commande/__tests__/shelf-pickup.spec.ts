import type { PickupOpening, PickupSlot } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import {
  entryKindOf,
  fromTimeWindowOf,
  nextQuarterOf,
  slotsAheadOf,
  todayLabelOf,
} from '../immediate-pickup';

/**
 * Le « Retrait boutique sur stock » du commercial (plan
 * `documentation/commandes/passation/plan-retrait-du-jour-sur-stock.md`, R2) :
 * jour imposé, un créneau à venir ou « à partir de » une heure.
 */

function slot(start: string, end: string): PickupSlot {
  return { id: `${start}-${end}`, start, end, access: 'public' };
}

/** Le pro de 5 h à 12 h, le public de 7 h à 19 h. */
const BOTH: PickupOpening = {
  proPickup: { start: '05:00', end: '12:00' },
  publicOpening: { start: '07:00', end: '19:00' },
};

describe('entryKindOf — chaque raccourci à sa porte', () => {
  it('garde le retrait immédiat au comptoir, et le retire ailleurs', () => {
    expect(entryKindOf('immediate', true)).toBe('immediate');
    expect(entryKindOf('immediate', false)).toBe('scheduled');
  });

  it('garde le retrait sur stock hors du comptoir, et le retire au comptoir', () => {
    expect(entryKindOf('shelf', false)).toBe('shelf');
    expect(entryKindOf('shelf', true)).toBe('scheduled');
  });

  it('laisse la commande programmée partout', () => {
    expect(entryKindOf('scheduled', true)).toBe('scheduled');
    expect(entryKindOf('scheduled', false)).toBe('scheduled');
  });
});

describe('slotsAheadOf — les créneaux pas encore finis', () => {
  const slots = [slot('07:00', '08:00'), slot('14:00', '15:00'), slot('16:00', '17:00')];

  it('garde le créneau en cours et ceux à venir', () => {
    expect(slotsAheadOf(slots, '14:30').map((entry) => entry.id)).toEqual([
      '14:00-15:00',
      '16:00-17:00',
    ]);
  });

  it('écarte un créneau qui finit à la minute même', () => {
    expect(slotsAheadOf(slots, '15:00').map((entry) => entry.id)).toEqual(['16:00-17:00']);
  });

  it('ne rend rien après le dernier', () => {
    expect(slotsAheadOf(slots, '18:00')).toEqual([]);
  });
});

describe('fromTimeWindowOf — « à partir de » jusqu’à la fermeture', () => {
  it('va jusqu’à la fin de la fenêtre qui contient l’heure', () => {
    expect(
      fromTimeWindowOf(
        { proPickup: null, publicOpening: { start: '07:00', end: '19:00' } },
        '16:00',
      ),
    ).toEqual({ start: '16:00', end: '19:00' });
  });

  it('prend la fenêtre qui finit le plus tard quand les deux contiennent l’heure', () => {
    expect(fromTimeWindowOf(BOTH, '09:00')).toEqual({ start: '09:00', end: '19:00' });
  });

  it('prend la seule fenêtre ouverte à cette heure', () => {
    expect(fromTimeWindowOf(BOTH, '06:00')).toEqual({ start: '06:00', end: '12:00' });
  });

  it('ne rend rien quand le point est fermé', () => {
    expect(fromTimeWindowOf(BOTH, '21:00')).toBeNull();
    expect(fromTimeWindowOf(BOTH, '19:00')).toBeNull();
  });

  it('ne rend rien sur un point sans heure déclarée', () => {
    expect(fromTimeWindowOf({ proPickup: null, publicOpening: null }, '10:00')).toBeNull();
  });
});

describe('nextQuarterOf — l’heure proposée', () => {
  // Des heures murales, construites en local : seules les heures comptent.
  function at(hours: number, minutes: number): Date {
    return new Date(2026, 10, 29, hours, minutes);
  }

  it('monte au quart d’heure suivant', () => {
    expect(nextQuarterOf(at(14, 7))).toBe('14:15');
    expect(nextQuarterOf(at(14, 50))).toBe('15:00');
  });

  it('passe au quart suivant même pile sur un quart', () => {
    expect(nextQuarterOf(at(14, 15))).toBe('14:30');
  });

  it('s’arrête au dernier quart de la journée', () => {
    expect(nextQuarterOf(at(23, 50))).toBe('23:45');
  });
});

describe('todayLabelOf — le jour imposé, en clair', () => {
  it('dit aujourd’hui et la date', () => {
    expect(todayLabelOf(new Date(2026, 10, 29, 10, 0))).toBe('aujourd’hui, dimanche 29 novembre');
  });
});
