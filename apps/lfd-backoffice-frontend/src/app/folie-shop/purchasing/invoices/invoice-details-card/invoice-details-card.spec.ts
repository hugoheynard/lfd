import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { INVOICE } from '../__tests__/invoice-fixture';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { InvoiceDetailsCard } from './invoice-details-card';

async function render(editable: boolean) {
  const changeDetails = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: SupplierInvoicesService, useValue: { changeDetails } },
    ],
  });
  const fixture = TestBed.createComponent(InvoiceDetailsCard);
  fixture.componentRef.setInput('invoice', INVOICE);
  fixture.componentRef.setInput('editable', editable);
  await fixture.whenStable();
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    changeDetails,
  };
}

describe('InvoiceDetailsCard', () => {
  it('montre le total dans sa devise, sans lien vers ce qu’on n’a pas le droit de lire', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-total]')?.textContent).toMatch(/392,00\sUSD/u);
    expect(root.querySelector('a, form')).toBeNull();
  });

  it('n’enregistre que ce qui a changé', async () => {
    const { card, changeDetails } = await render(true);
    await card.save();
    expect(changeDetails).not.toHaveBeenCalled();
    card.number.set('F-2020-13');
    await Promise.all([card.save(), card.save()]);
    expect(changeDetails).toHaveBeenCalledExactlyOnceWith('inv_1', {
      number: 'F-2020-13',
      issuedOn: '2020-03-01',
    });
  });
});
