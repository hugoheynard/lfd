import { afterEach, describe, expect, it } from 'vitest';

import { arrivalIn, takeArrival } from './arrival';

describe('venir de « Scanner »', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('lit le code et la séance, ou rien', () => {
    expect(arrivalIn('#ouvrir=abc-1&seance=s_1')).toEqual({ code: 'abc-1', sessionId: 's_1' });
    for (const hash of ['', '#', '#ouvrir=abc', '#seance=s_1', '#ouvrir=%20&seance=s_1']) {
      expect(arrivalIn(hash)).toBeNull();
    }
  });

  it('efface le code de l’adresse avant de s’en servir', () => {
    window.history.replaceState(null, '', '/?x=1#ouvrir=abc&seance=s_1');
    expect(takeArrival(window)).toEqual({ code: 'abc', sessionId: 's_1' });
    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('?x=1');
  });
});
