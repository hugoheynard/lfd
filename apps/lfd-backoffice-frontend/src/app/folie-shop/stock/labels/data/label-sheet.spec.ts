import { describe, expect, it } from 'vitest';

import { label } from '../__tests__/label-fixture';
import { LABEL_FORMATS } from './label-formats';
import { type PrintableLabel, printableLabel, sheetsOf } from './label-sheet';

const LARGE = LABEL_FORMATS['a4-24'];

function labels(count: number): readonly PrintableLabel[] {
  const printable = printableLabel(label(), LARGE);
  return printable === null ? [] : Array<PrintableLabel>(count).fill(printable);
}

describe('printableLabel', () => {
  it('porte le nom, la taille et la couleur, et le prix s’il existe', () => {
    expect(printableLabel(label(), LARGE)).toMatchObject({
      name: 'T-shirt Folie',
      details: 'M · Noir',
      price: expect.stringContaining('25,00'),
    });
    expect(printableLabel(label({ priceCents: null }), LARGE)?.price).toBeNull();
  });

  it('rien pour un article inconnu du catalogue', () => {
    expect(printableLabel(label({ article: null }), LARGE)).toBeNull();
  });
});

describe('sheetsOf', () => {
  it('finit une planche entamée, puis passe à la suivante', () => {
    const sheets = sheetsOf(labels(4), LARGE, 23);
    expect(sheets.map((sheet) => sheet.length)).toEqual([24, 2]);
    expect(sheets[0]?.filter((cell) => cell === null)).toHaveLength(22);
    expect(sheets[0]?.[22]).not.toBeNull();
  });

  it('une planche juste pleine n’en ouvre pas une autre, et rien n’en fait aucune', () => {
    expect(sheetsOf(labels(24), LARGE, 1)).toHaveLength(1);
    expect(sheetsOf([], LARGE, 5)).toEqual([]);
  });
});
