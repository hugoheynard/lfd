import { expect, it } from 'vitest';

import { GONE_MS, HeldCode } from './held-code';

it('un billet resté sous l’objectif ne se lit qu’une fois ; parti puis revenu, une seconde', () => {
  const held = new HeldCode();
  expect(held.isNew('A', 0)).toBe(true);
  expect(held.isNew('A', 1_000)).toBe(false);
  // Une image floue n'est pas un départ.
  expect(held.isNew(null, 1_500)).toBe(false);
  expect(held.isNew('A', 2_500)).toBe(false);
  expect(held.isNew(null, 2_500 + GONE_MS)).toBe(false);
  expect(held.isNew('A', 2_600 + GONE_MS)).toBe(true);
});

it('le billet suivant se lit sans attendre', () => {
  const held = new HeldCode();
  expect(held.isNew('A', 0)).toBe(true);
  expect(held.isNew('B', 100)).toBe(true);
});
