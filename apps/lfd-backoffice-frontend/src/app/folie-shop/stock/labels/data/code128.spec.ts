import { describe, expect, it } from 'vitest';

import { code128, CODE128_PATTERNS, code128Check, code128Symbols } from './code128';

const sum = (pattern: string): number =>
  [...pattern].reduce((all, width) => all + Number(width), 0);
const dark = (pattern: string): number =>
  sum([...pattern].filter((_, rank) => rank % 2 === 0).join(''));

describe('CODE128_PATTERNS', () => {
  it('tient les propriétés de la norme : 11 modules, un noir pair, aucun doublon', () => {
    const symbols = CODE128_PATTERNS.slice(0, 106);
    expect(CODE128_PATTERNS).toHaveLength(107);
    expect(new Set(CODE128_PATTERNS).size).toBe(107);
    for (const pattern of symbols) {
      expect([pattern.length, sum(pattern), dark(pattern) % 2], pattern).toEqual([6, 11, 0]);
    }
    expect(CODE128_PATTERNS[106]).toBe('2331112');
  });

  it('a les motifs publiés des départs et de quelques caractères', () => {
    expect(CODE128_PATTERNS.slice(103, 106)).toEqual(['211412', '211214', '211232']);
    // L'espace, le 0 et le A.
    expect([0, 16, 33].map((value) => CODE128_PATTERNS[value])).toEqual([
      '212222',
      '123122',
      '111323',
    ]);
  });
});

describe('code128', () => {
  it('rend la clé publiée de l’exemple « PJJ123C » : 54 en jeu A', () => {
    expect(code128Check([103, 48, 42, 42, 17, 18, 19, 35])).toBe(54);
    // En jeu B, seul le départ change, d'une unité.
    expect(code128Symbols('PJJ123C')).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
  });

  it('une référence reste en jeu B : 14 caractères font 189 modules', () => {
    const code = code128('FS-K7M3QT-M-03');
    expect(code).toMatchObject({ modules: 189, quietLeft: 10, quietRight: 10 });
    expect(code?.bars[0]).toEqual({ start: 0, width: 2 });
    const last = code?.bars.at(-1);
    expect((last?.start ?? 0) + (last?.width ?? 0)).toBe(189);
  });

  it('passe en jeu C pour une longue suite de chiffres', () => {
    expect(code128Symbols('123456').slice(0, -2)).toEqual([105, 12, 34, 56]);
    // Un nombre impair : le premier chiffre reste en B.
    expect(code128Symbols('A12345').slice(0, -2)).toEqual([104, 33, 17, 99, 23, 45]);
    // Au milieu, quatre chiffres ne valent pas l'aller-retour.
    expect(code128Symbols('A1234B').slice(0, -2)).toEqual([104, 33, 17, 18, 19, 20, 34]);
  });

  it('refuse ce que la norme ne code pas', () => {
    expect(code128('É-1')).toBeNull();
    expect(code128('')).toBeNull();
  });
});
