import { describe, expect, it } from 'vitest';

import { levelOne, levelTwo, matching, type Groupable } from './workspace-levels';

function card(
  value: string,
  label: string,
  group: string | null = null,
  current = false,
): Groupable {
  return {
    value,
    label,
    note: '',
    current,
    group,
    groupName: group === null ? null : 'La Folie Douce',
  };
}

const PERSO = card('personal', 'Perso');
const PRINCIPAL = card('lfd', 'La Folie Douce');
const CAFE = card('cafe', 'Café Martin');
const VAL = card('val', "Val d'Isère", 'lfd');
const MERIBEL = card('meribel', 'Méribel', 'lfd');

describe('levelOne', () => {
  it('range les sites sous leur établissement, en une carte qui les compte', () => {
    const entries = levelOne([PERSO, PRINCIPAL, CAFE, VAL, MERIBEL]);

    expect(entries.map((entry) => [entry.label, entry.opens, entry.sites])).toEqual([
      ['Perso', null, 0],
      ['La Folie Douce', 'lfd', 2],
      ['Café Martin', null, 0],
    ]);
  });

  it('un site en cours marque son établissement et se nomme dans la note', () => {
    const entries = levelOne([PERSO, PRINCIPAL, { ...VAL, current: true }, MERIBEL]);
    const group = entries.find((entry) => entry.opens === 'lfd');

    expect(group?.current).toBe(true);
    expect(group?.currentSite).toBe("Val d'Isère");
  });

  it('un groupe dont le principal manque garde sa carte, sans espace propre', () => {
    const entries = levelOne([PERSO, VAL, MERIBEL]);

    expect(entries.at(-1)).toMatchObject({
      card: null,
      opens: 'lfd',
      label: 'La Folie Douce',
      sites: 2,
    });
  });
});

describe('levelTwo', () => {
  it('l’espace propre de l’établissement en tête, puis ses sites', () => {
    const cards = levelTwo([PERSO, PRINCIPAL, CAFE, VAL, MERIBEL], 'lfd');

    expect(cards.map((c) => c.value)).toEqual(['lfd', 'val', 'meribel']);
  });
});

describe('matching', () => {
  it('cherche sans casse ni accents, et garde l’espace en cours', () => {
    const cards = matching([{ ...PERSO, current: true }, VAL, MERIBEL], 'meri');

    expect(cards.map((c) => c.value)).toEqual(['personal', 'meribel']);
    expect(matching([VAL], 'ISERE').map((c) => c.value)).toEqual(['val']);
  });

  it('un filtre vide rend tout', () => {
    expect(matching([VAL, MERIBEL], '  ')).toHaveLength(2);
  });
});
