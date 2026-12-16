import { describe, expect, it } from 'vitest';

import { EAN, label } from '../__tests__/label-fixture';
import { codeFor, codesFor, fullWidth } from './label-code';
import { LABEL_FORMATS, perSheet } from './label-formats';

const [LARGE, SMALL] = [LABEL_FORMATS['a4-24'], LABEL_FORMATS['a4-65']];

describe('LABEL_FORMATS', () => {
  it('remplissent une feuille A4, marges comprises', () => {
    expect([perSheet(LARGE), perSheet(SMALL)]).toEqual([24, 65]);
    expect(LARGE).toMatchObject({ leftMm: 0, topMm: 0.5 });
    expect(SMALL).toMatchObject({ leftMm: 4.75, topMm: 10.7 });
  });
});

describe('codeFor', () => {
  it('l’EAN-13 du fabricant d’abord, la référence sinon', () => {
    expect(codeFor(label({ gtin: EAN }), LARGE)?.code.symbology).toBe('ean13');
    expect(codeFor(label(), LARGE)?.code).toMatchObject({
      symbology: 'code128',
      text: 'FS-K7M3QT-M-03',
    });
    // Un EAN-8 ou un GTIN-14 ne se dessine pas en EAN-13 : la référence le remplace.
    expect(codeFor(label({ gtin: '96385074' }), LARGE)?.code.symbology).toBe('code128');
  });

  it('une référence ne tient pas sur la petite étiquette, un EAN-13 si', () => {
    expect(codeFor(label(), SMALL)).toBeNull();
    expect(codeFor(label({ gtin: EAN }), SMALL)?.moduleMm).toBeGreaterThanOrEqual(0.264);
  });

  it('un code dessiné tient dans sa place, à 0,25 mm par barre au moins', () => {
    for (const [format, gtin] of [
      [LARGE, null],
      [LARGE, EAN],
      [SMALL, EAN],
    ] as const) {
      const sized = codeFor(label({ gtin }), format);
      expect(sized).not.toBeNull();
      if (sized !== null) {
        expect(sized.moduleMm).toBeGreaterThanOrEqual(0.25);
        expect(fullWidth(sized.code) * sized.moduleMm).toBeLessThanOrEqual(
          format.codeWidthMm + 1e-9,
        );
      }
    }
  });

  it('une référence longue n’a pas de barres lisibles', () => {
    expect(codeFor(label({ sku: `FS-${'X'.repeat(30)}` }), LARGE)).toBeNull();
  });
});

describe('codesFor', () => {
  const kinds = (gtin: string | null, format: typeof LARGE) => {
    const codes = codesFor(label({ gtin }), format);
    return [codes?.bars?.code.symbology ?? null, codes?.qr?.text ?? null];
  };

  it('la grande porte les deux, et le QR dit le texte du code-barres', () => {
    expect(kinds(null, LARGE)).toEqual(['code128', 'FS-K7M3QT-M-03']);
    expect(kinds(EAN, LARGE)).toEqual(['ean13', EAN]);
    // Un UPC-A s'imprime en EAN-13 : le QR prend aussi le zéro de tête.
    expect(kinds('036000291452', LARGE)).toEqual(['ean13', '0036000291452']);
    // Un EAN-8 ne s'imprime pas : la référence des deux côtés.
    expect(kinds('96385074', LARGE)).toEqual(['code128', 'FS-K7M3QT-M-03']);
  });

  it('la petite porte l’EAN-13 s’il existe, sinon le QR', () => {
    expect(kinds(EAN, SMALL)).toEqual(['ean13', null]);
    expect(kinds(null, SMALL)).toEqual([null, 'FS-K7M3QT-M-03']);
  });

  it('une référence longue garde le QR ; démesurée, plus rien', () => {
    expect(codesFor(label({ sku: `FS-${'X'.repeat(30)}` }), LARGE)).toMatchObject({ bars: null });
    expect(codesFor(label({ sku: `FS-${'X'.repeat(80)}` }), LARGE)).toBeNull();
  });
});
