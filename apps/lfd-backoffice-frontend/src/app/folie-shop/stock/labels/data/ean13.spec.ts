import { describe, expect, it } from 'vitest';

import { EAN } from '../__tests__/label-fixture';
import { ean13, ean13Modules, gtinCheck } from './ean13';

describe('ean13', () => {
  it('rend les clés publiées', () => {
    expect(gtinCheck('400638133393')).toBe(1);
    expect(gtinCheck('590123412345')).toBe(7);
    expect(gtinCheck('03600029145')).toBe(2);
  });

  it('dessine les motifs GS1 de 4006381333931', () => {
    // Premier chiffre 4 : jeux A B A A B B pour 0 0 6 3 8 1, puis C pour 3 3 3 9 3 1.
    expect(ean13Modules(EAN)).toBe(
      [
        '101',
        ...['0001101', '0100111', '0101111', '0111101', '0001001', '0110011'],
        '01010',
        ...['1000010', '1000010', '1000010', '1110100', '1000010', '1100110'],
        '101',
      ].join(''),
    );
  });

  it('fait 95 modules, avec les zones blanches de GS1', () => {
    expect(ean13(EAN)).toMatchObject({ modules: 95, quietLeft: 11, quietRight: 7, text: EAN });
    // 3 gardes de 2 barres, et 2 barres par chiffre dessiné.
    expect(ean13(EAN)?.bars).toHaveLength(30);
  });

  it('un UPC-A de 12 chiffres est le même article précédé d’un zéro', () => {
    expect(ean13('036000291452')?.text).toBe('0036000291452');
  });

  it('refuse une autre longueur, et une clé fausse', () => {
    expect(ean13('96385074')).toBeNull();
    expect(ean13('4006381333932')).toBeNull();
  });
});
