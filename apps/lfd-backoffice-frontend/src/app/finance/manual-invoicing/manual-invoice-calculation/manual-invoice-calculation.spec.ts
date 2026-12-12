import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { CALCULATION } from '../manual-invoicing.testing';
import { ManualInvoiceCalculation } from './manual-invoice-calculation';

/** Le calcul se LIT tel que le serveur l'a rendu : rien n'y est recompté. */

describe('ManualInvoiceCalculation', () => {
  it('montre les lignes, les motifs, la ventilation et le TTC servis', async () => {
    TestBed.configureTestingModule({ imports: [ManualInvoiceCalculation] });
    const fixture = TestBed.createComponent(ManualInvoiceCalculation);
    fixture.componentRef.setInput('calculation', CALCULATION);
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const text = host.textContent ?? '';

    expect(text).toContain('Brioche');
    expect(text).toContain('Remise du groupe Buffet');
    expect(text).toContain('Remise sur la facture (5 %)');
    expect(text).toContain('Livraison');
    expect(text).toContain('TVA 5,5 %');
    expect(host.querySelector('[data-calculation-ttc]')?.textContent).toContain('17,57');
  });
});
