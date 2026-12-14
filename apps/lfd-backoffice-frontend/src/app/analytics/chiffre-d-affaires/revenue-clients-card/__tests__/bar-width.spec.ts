import { describe, expect, it } from 'vitest';

import { barWidthOf } from '../revenue-clients-card';

describe('barWidthOf', () => {
  it('donne la barre pleine au premier client, les autres en proportion', () => {
    expect(barWidthOf(20_000, 20_000)).toBe(100);
    expect(barWidthOf(5_000, 20_000)).toBe(25);
    expect(barWidthOf(1, 3)).toBe(33);
  });

  it('ne dessine rien quand personne n’a acheté', () => {
    expect(barWidthOf(0, 0)).toBe(0);
  });
});
