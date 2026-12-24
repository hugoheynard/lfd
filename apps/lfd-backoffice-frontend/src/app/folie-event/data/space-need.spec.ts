import type { FolieEventSpaceOptionView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { namesOf, spacesFor } from './space-need';

const space = (
  name: string,
  maxAttendance: number | null,
  over: Partial<FolieEventSpaceOptionView> = {},
): FolieEventSpaceOptionView => ({
  id: name,
  name,
  maxAttendance,
  archived: false,
  chosen: false,
  busy: false,
  ...over,
});
const FRUIT = space('La Fruitière', 140);
const KITCHEN = space('La Petite Cuisine', 90);
const GROUND = space('Folie Ground', 150);
const TERRACE = space('La Terrasse', 300);
const ALL = [GROUND, FRUIT, KITCHEN, TERRACE];

const named = (sold: number, selected: readonly string[] = [], spaces = ALL) =>
  spacesFor(sold, new Set(selected), spaces)?.map(({ name }) => name) ?? null;

describe('spacesFor', () => {
  it('propose au plus juste, sans choisir d’avance un ordre', () => {
    expect(named(0)).toEqual([]);
    expect(named(96)).toEqual(['La Fruitière']);
    expect(named(140)).toEqual(['La Fruitière']);
    expect(named(152)).toEqual(['La Fruitière', 'La Petite Cuisine']);
    expect(named(250)).toEqual(['Folie Ground', 'La Fruitière']);
  });

  it('garde ce qui est déjà coché, et ne complète que s’il le faut', () => {
    expect(named(140, ['La Fruitière'])).toEqual(['La Fruitière']);
    expect(named(141, ['La Fruitière'])).toEqual(['La Fruitière', 'La Petite Cuisine']);
    expect(named(10, ['La Terrasse'])).toEqual(['La Terrasse']);
  });

  it('écarte un espace pris, archivé ou sans jauge', () => {
    const others = [
      { ...KITCHEN, busy: true },
      { ...GROUND, archived: true },
      space('L’Atelier', null),
      FRUIT,
      TERRACE,
    ];
    expect(named(141, ['La Fruitière'], others)).toEqual(['La Fruitière', 'La Terrasse']);
    expect(named(10, ['L’Atelier'], others)).toBeNull();
  });

  it('ne propose rien quand tout le lieu n’y suffit pas', () => {
    expect(named(1000)).toBeNull();
    expect(named(5, [], [])).toBeNull();
    expect(named(1)).toEqual(['La Petite Cuisine']);
  });

  it('se dit en français', () => {
    expect(namesOf([FRUIT, KITCHEN])).toBe('La Fruitière et La Petite Cuisine');
  });
});
