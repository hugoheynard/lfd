import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { ManualInvoicePreview } from '../manual-invoice-preview';
import { CALCULATION } from '../manual-invoicing.testing';
import { ManualInvoicePreviewCard } from './manual-invoice-preview-card';

/** Chaque état de l'aperçu a sa forme : le manque, le refus et les totaux, tels que dits. */

async function render(preview: ManualInvoicePreview): Promise<HTMLElement> {
  TestBed.configureTestingModule({ imports: [ManualInvoicePreviewCard] });
  const fixture = TestBed.createComponent(ManualInvoicePreviewCard);
  fixture.componentRef.setInput('preview', preview);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ManualInvoicePreviewCard', () => {
  it('dit ce qui manque', async () => {
    const host = await render({ state: 'incomplete', problem: 'Ligne 1 : le libellé manque.' });
    expect(host.querySelector('[data-preview-incomplete]')?.textContent).toContain('Ligne 1');
  });

  it('dit le refus du serveur tel quel', async () => {
    const host = await render({ state: 'refused', message: 'Le groupe deviendrait négatif.' });
    expect(host.querySelector('[data-preview-refused]')?.textContent).toContain(
      'Le groupe deviendrait négatif.',
    );
  });

  it('montre les totaux rendus', async () => {
    const host = await render({ state: 'ready', calculation: CALCULATION });
    expect(host.querySelector('[data-calculation-ttc]')?.textContent).toContain('17,57');
  });
});
