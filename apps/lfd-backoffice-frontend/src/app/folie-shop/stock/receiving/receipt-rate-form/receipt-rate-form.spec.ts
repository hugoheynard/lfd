import { TestBed } from '@angular/core/testing';
import type { SetFolieShopReceiptRatePayload } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { ReceiptValuesService } from '../data/receipt-values.service';
import { ReceiptRateForm } from './receipt-rate-form';

async function render(saved: SetFolieShopReceiptRatePayload | null) {
  const setRate = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [{ provide: ReceiptValuesService, useValue: { setRate } }],
  });
  const fixture = TestBed.createComponent(ReceiptRateForm);
  fixture.componentRef.setInput('receiptId', 'rcp_1');
  fixture.componentRef.setInput('currencyCode', 'USD');
  fixture.componentRef.setInput('saved', saved);
  await fixture.whenStable();
  return { form: fixture.componentInstance, setRate };
}

describe('ReceiptRateForm', () => {
  it('envoie le taux en texte, jamais en flottant', async () => {
    const { form, setRate } = await render(null);
    form.perEuro.set('1,0832');
    form.ratedOn.set('2020-03-01');
    expect(form.canSave()).toBe(false);
    form.source.set(' BNP ');
    await form.save();
    expect(setRate).toHaveBeenCalledWith('rcp_1', 'USD', {
      perEuro: '1.0832',
      ratedOn: '2020-03-01',
      source: 'BNP',
    });
  });

  it('refuse un taux illisible, nul, ou déjà enregistré', async () => {
    const { form } = await render({ perEuro: '1.0832', ratedOn: '2020-03-01', source: 'BNP' });
    expect(form.perEuro()).toBe('1,0832');
    expect(form.canSave()).toBe(false);
    for (const wrong of ['0', '1,12345678', 'un']) {
      form.perEuro.set(wrong);
      expect(form.canSave()).toBe(false);
    }
    form.perEuro.set('1,09');
    expect(form.canSave()).toBe(true);
  });
});
