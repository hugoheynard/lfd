import { describe, expect, it } from 'vitest';

import { INVOICE, LINE, SETTLED_INVOICE } from '../__tests__/invoice-fixture';
import { gapLabel, gapRows, validationBlockers } from './invoice-words';

describe('gapLabel', () => {
  it('dit l’écart de prix dans la devise de la facture, et son sens', () => {
    const [unreceived, price] = LINE.gaps;
    if (unreceived === undefined || price === undefined) {
      throw new Error('fixture');
    }
    expect(gapLabel(unreceived, INVOICE)).toBe('12 pièces facturées, pas reçues');
    expect(gapLabel(price, INVOICE).replace(/\s/gu, ' ')).toBe(
      '0,40 USD de plus par pièce que la commande, sur 80 pièces',
    );
    expect(gapLabel({ ...price, unitGapMinor: -3 }, INVOICE)).toContain('de moins');
    expect(gapLabel({ ...unreceived, kind: 'uninvoiced', pieces: 1 }, INVOICE)).toBe(
      '1 pièce reçue, pas facturée',
    );
  });
});

describe('gapRows', () => {
  it('met en tête ce qui reste à accepter', () => {
    expect(gapRows(INVOICE).map(({ gap }) => gap.kind)).toEqual(['price', 'unreceived']);
  });
});

describe('validationBlockers', () => {
  it('attend une ligne, puis chaque écart accepté', () => {
    expect(validationBlockers({ ...INVOICE, lines: [] })[0]).toContain('Ajoutez');
    expect(validationBlockers(INVOICE)[0]).toContain('Un écart reste');
    expect(validationBlockers(SETTLED_INVOICE)).toEqual([]);
  });

  it('retient un autre prix sur des pièces encore attendues, même accepté', () => {
    const lines = SETTLED_INVOICE.lines.map((line) => ({ ...line, awaitsReceipt: true }));
    expect(validationBlockers({ ...SETTLED_INVOICE, lines })[0]).toContain(
      'doivent encore arriver',
    );
  });
});
