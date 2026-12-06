import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import {
  ORIGIN_PLACED_AT,
  possibleSupplement,
} from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import { SupplementPreview } from './supplement-preview';

/**
 * Le complément de l'aperçu : le prix au jour de la passation de l'origine,
 * le jour de l'origine, sans port, les remises rejouées distinctes du
 * plafond, et les deux totaux. Des instants seulement affichés : aucun n'est
 * comparé à l'horloge.
 */
function render(discountCents: number, ceilingCents: number): HTMLElement {
  const preview = possibleSupplement();
  if (preview.kind !== 'possible') {
    throw new Error('aperçu attendu');
  }
  TestBed.configureTestingModule({ imports: [SupplementPreview] });
  const fixture = TestBed.createComponent(SupplementPreview);
  fixture.componentRef.setInput('pricedAsOf', ORIGIN_PLACED_AT);
  fixture.componentRef.setInput('receivedOn', preview.receivedOn);
  fixture.componentRef.setInput('lines', preview.lines);
  fixture.componentRef.setInput('discountCents', discountCents);
  fixture.componentRef.setInput('ceilingCents', ceilingCents);
  fixture.componentRef.setInput('totalHtCents', 250);
  fixture.componentRef.setInput('totalCents', 264);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('SupplementPreview', () => {
  it('dit le prix, le jour, le port, les lignes et les deux totaux', () => {
    const page = render(0, 0);

    expect(page.querySelector('[data-supplement-priced]')?.textContent).toContain(
      'Au prix du 10 novembre 2026',
    );
    expect(page.querySelector('[data-supplement-day]')?.textContent).toContain(
      'Remis le 12 novembre 2026',
    );
    expect(page.querySelector('[data-supplement-fee]')?.textContent).toContain(
      'Sans frais de port',
    );
    expect(page.textContent).toContain('Croissant');
    expect(page.querySelector('[data-supplement-total]')?.textContent).toBe(
      `${euros(250)} HT — ${euros(264)} TTC`,
    );
    expect(page.querySelector('[data-supplement-discount]')).toBeNull();
    expect(page.querySelector('[data-supplement-ceiling]')).toBeNull();
  });

  it('sépare le plafond des remises rejouées', () => {
    const page = render(100, 60);

    expect(page.querySelector('[data-supplement-discount]')?.textContent).toContain(
      `−${euros(40)} HT`,
    );
    expect(page.querySelector('[data-supplement-ceiling]')?.textContent).toContain(
      `−${euros(60)} HT`,
    );
  });
});
