import { describe, expect, it } from 'vitest';

import { COUNT_VALUE, WRITE_OFF_VALUE } from '../__tests__/approval-fixture';
import { countSheet, rowPieces, samePieces, writeOffSheet } from './approval-sheet';

describe('countSheet', () => {
  it('signe les pièces, et ne prend pas un coût inconnu pour zéro euro', () => {
    const sheet = countSheet(COUNT_VALUE);
    expect(sheet.rows.map(rowPieces)).toEqual(['− 2', '+ 1']);
    expect(sheet.rows[0]?.value).toContain('24,00');
    expect(sheet.rows[1]?.value).toBe('Coût inconnu');
    expect(sheet.hasUnvalued).toBe(true);
    expect(sheet.total).toContain('24,00');
  });
});

describe('writeOffSheet', () => {
  it('sort les pièces du stock, et raconte la perte', () => {
    const sheet = writeOffSheet(WRITE_OFF_VALUE);
    expect(sheet.rows.map(rowPieces)).toEqual(['− 3']);
    expect(sheet.story).toBe('Abîmé. Dégât des eaux.');
    expect(sheet.hasUnvalued).toBe(false);
  });
});

describe('samePieces', () => {
  it('une valeur qui glisse ne redemande rien ; une pièce ou un état, si', () => {
    const shown = countSheet(COUNT_VALUE);
    expect(samePieces(shown, { ...shown, total: '25 €' })).toBe(true);
    expect(samePieces(shown, { ...shown, pending: false })).toBe(false);
    expect(samePieces(shown, { ...shown, rows: shown.rows.slice(1) })).toBe(false);
  });
});
