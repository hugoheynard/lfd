import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { correctablePreview } from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import { CorrectionPreview } from './correction-preview';

/** Le bon corrigé de l'aperçu : son numéro, ses lignes avant et après, le facturable avant et après. */
describe('CorrectionPreview', () => {
  it('dit le bon, ses lignes remises et corrigées, et les deux facturables', () => {
    const preview = correctablePreview();
    if (preview.kind !== 'correctable') {
      throw new Error('aperçu attendu');
    }
    TestBed.configureTestingModule({ imports: [CorrectionPreview] });
    const fixture = TestBed.createComponent(CorrectionPreview);
    fixture.componentRef.setInput('noteNumber', preview.noteNumber);
    fixture.componentRef.setInput('lines', preview.lines);
    fixture.componentRef.setInput('billableBeforeCents', preview.seen.billableBeforeCents);
    fixture.componentRef.setInput('billableAfterCents', preview.seen.billableAfterCents);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('Le bon CMD-2026-0042-1, remis puis corrigé');
    expect(page.textContent).toContain('Croissant');
    expect(page.querySelector('[data-delivered-before]')?.textContent).toBe(`${euros(4_250)} TTC`);
    expect(page.querySelector('[data-delivered-after]')?.textContent).toBe(`${euros(2_550)} TTC`);
  });
});
