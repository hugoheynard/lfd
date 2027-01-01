import { describe, expect, it } from 'vitest';

import { entryTimes, nightRecap, paceAt, paceTrace } from './night';

const MINUTE = 60_000;
/** Un début de quart d'heure : ces fonctions ne lisent pas l'horloge, seuls les écarts comptent. */
const START = 1_000 * 15 * MINUTE;

const passed = (minutes: number, kind: 'ticket_entry' | 'walk_in' | 'exit' = 'ticket_entry') => ({
  kind,
  deviceAt: new Date(START + minutes * MINUTE).toISOString(),
});

describe('le rythme', () => {
  it('compte les entrées, jamais les sorties, dans l’ordre', () => {
    expect(entryTimes([passed(3), passed(1, 'walk_in'), passed(2, 'exit')])).toEqual([
      START + MINUTE,
      START + 3 * MINUTE,
    ]);
  });

  it('se mesure sur cinq minutes, et retombe à zéro', () => {
    const times = Array.from({ length: 10 }, () => START);
    expect(paceAt(times, START)).toBe(2);
    expect(paceAt(times, START + 5 * MINUTE - 1)).toBe(2);
    expect(paceAt(times, START + 5 * MINUTE)).toBe(0);
  });

  it('ne dit pas zéro quand quelqu’un passe', () => {
    expect(paceAt([START], START)).toBe(1);
  });

  it('trace une minute par point, la plus récente à la fin', () => {
    const now = START + 10 * MINUTE;
    expect(paceTrace([now, now, now - 2 * MINUTE, now - 3 * MINUTE], now, 3)).toEqual([1, 0, 2]);
  });
});

describe('le bilan', () => {
  it('sans personne, ne montre ni pic ni barres', () => {
    expect(nightRecap('Porte A', [passed(0, 'exit')], 2)).toEqual({
      door: 'Porte A',
      entries: 0,
      peak: null,
      refusals: 2,
      quarters: [],
    });
  });

  it('garde les quarts d’heure vides entre deux entrées', () => {
    const { quarters } = nightRecap('Porte A', [passed(0), passed(14), passed(31)], 0);
    expect(quarters).toEqual([
      { at: START, entries: 2 },
      { at: START + 15 * MINUTE, entries: 0 },
      { at: START + 30 * MINUTE, entries: 1 },
    ]);
  });

  it('date le pic du moment le plus dense, même à cheval sur deux quarts d’heure', () => {
    const rush = Array.from({ length: 10 }, (_, rank) => passed(13 + rank * 0.4));
    const { peak } = nightRecap('Porte A', [passed(0), ...rush, passed(40)], 0);
    expect(peak).toEqual({ perMinute: 2, at: START + 16.6 * MINUTE });
  });
});
