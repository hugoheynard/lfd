import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EAN, label } from '../__tests__/label-fixture';
import { LABEL_FORMATS } from '../data/label-formats';
import { printableLabel, sheetsOf } from '../data/label-sheet';
import { LabelSheets } from './label-sheets';

describe('LabelSheets', () => {
  it('pose chaque étiquette dans sa case, avec sa référence en clair', async () => {
    const format = LABEL_FORMATS['a4-24'];
    const labels = [label(), label({ sku: 'FS-MUG-01', gtin: EAN, priceCents: null })].flatMap(
      (one) => printableLabel(one, format) ?? [],
    );
    const fixture = TestBed.createComponent(LabelSheets);
    fixture.componentRef.setInput('format', format);
    fixture.componentRef.setInput('sheets', sheetsOf(labels, format, 24));
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.classList.contains('print-sheets')).toBe(true);
    const sheets = [...root.querySelectorAll('[data-sheet]')];
    expect(sheets).toHaveLength(2);
    expect(sheets[0]?.querySelectorAll('[data-empty]')).toHaveLength(23);
    expect(sheets[0]?.textContent).toContain('FS-K7M3QT-M-03');
    expect(sheets[0]?.textContent).toContain('25,00');
    expect(root.querySelectorAll('[data-qr]')).toHaveLength(2);
    // Une seule planche à l'écran ; l'imprimante les prend toutes.
    expect(sheets.map((sheet) => sheet.classList.contains('aside'))).toEqual([false, true]);
    expect(sheets[1]?.textContent).toContain(EAN);
    expect(sheets[1]?.textContent).toContain('FS-MUG-01');
    expect(sheets[1]?.querySelector('.price')).toBeNull();
  });
});
