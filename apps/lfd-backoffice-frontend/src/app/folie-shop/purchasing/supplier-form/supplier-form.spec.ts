import { TestBed } from '@angular/core/testing';
import type { FolieShopSupplierDetails } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { CURRENCIES, SUPPLIER } from '../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../data/purchasing-references.service';
import { SupplierForm } from './supplier-form';

async function render(initial: FolieShopSupplierDetails | null) {
  TestBed.configureTestingModule({
    providers: [
      { provide: PurchasingReferencesService, useValue: { currencies: async () => CURRENCIES } },
    ],
  });
  const fixture = TestBed.createComponent(SupplierForm);
  fixture.componentRef.setInput('initial', initial);
  const sent: FolieShopSupplierDetails[] = [];
  fixture.componentInstance.submitted.subscribe((details) => sent.push(details));
  await fixture.whenStable();
  return { fixture, form: fixture.componentInstance, sent };
}

describe('SupplierForm', () => {
  it('attend tout ce que l’API demande ; un délai de zéro jour en est un', async () => {
    const { form, sent } = await render(null);
    form.name.set(' Atelier Porto ');
    form.country.set('pt');
    form.currency.set('EUR');
    form.manufacturingDays.set(20);
    form.submit();
    expect(sent).toEqual([]);
    form.transitDays.set(0);
    form.submit();
    expect(sent).toEqual([
      {
        name: 'Atelier Porto',
        countryCode: 'PT',
        currencyCode: 'EUR',
        contact: null,
        manufacturingLeadDays: 20,
        transitLeadDays: 0,
      },
    ]);
  });

  it('fait relire le nom du pays et de la devise', async () => {
    const { fixture } = await render(SUPPLIER);
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('Chine (CN)');
    const fields = (fixture.nativeElement as HTMLElement).querySelectorAll('input');
    expect([...fields].some(({ value }) => value.includes('(USD)'))).toBe(true);
  });

  it('en correction, n’envoie que si quelque chose a changé', async () => {
    const { form } = await render(SUPPLIER);
    expect(form.canSubmit()).toBe(false);
    form.contact.set('Mme Li');
    expect(form.canSubmit()).toBe(true);
  });
});
